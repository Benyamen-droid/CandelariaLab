"""Convert a bounded OSM extract into a reproducible pedestrian graph; no routing library."""

import hashlib
import json
import math
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from candelarialab import WARNING
from candelarialab.core.domain import Scenario
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/osm/puno-centro.source.json"
BBOX = [
    -15.844,
    -70.032,
    -15.837,
    -70.024,
]  # Explicit experimental coverage, south/west/north/east.
URL = "https://api.openstreetmap.org/api/0.6/map?bbox=-70.034,-15.845,-70.022,-15.835"
ALLOWED = {
    "residential",
    "living_street",
    "tertiary",
    "secondary",
    "unclassified",
    "service",
    "pedestrian",
    "footway",
    "steps",
    "path",
    "track",
}
RESTRICTED = {"no", "private", "customers", "delivery", "agricultural", "forestry"}


def save_source():
    """Strip editing usernames/UIDs; retain only geographic features used by this app."""
    if SOURCE.exists():
        return
    raw = ROOT / "data/osm/puno-centro.osm"
    root = ET.parse(raw).getroot()
    nodes = {
        int(n.get("id")): {
            "id": int(n.get("id")),
            "lat": float(n.get("lat")),
            "lon": float(n.get("lon")),
        }
        for n in root.findall("node")
    }
    ways, context = [], []
    for w in root.findall("way"):
        tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
        refs = [int(n.get("ref")) for n in w.findall("nd")]
        if tags.get("highway") in ALLOWED and tags.get("area") != "yes":
            ways.append(
                {
                    "id": int(w.get("id")),
                    "nodes": refs,
                    "tags": {
                        k: v
                        for k, v in tags.items()
                        if k
                        in {
                            "name",
                            "highway",
                            "access",
                            "foot",
                            "oneway:foot",
                            "foot:forward",
                            "foot:backward",
                            "bridge",
                            "tunnel",
                            "layer",
                        }
                    },
                }
            )
        elif tags.get("building") or tags.get("leisure") in {"park", "garden"}:
            if all(r in nodes for r in refs):
                context.append(
                    {
                        "kind": "building" if tags.get("building") else "park",
                        "geometry": [[nodes[r]["lat"], nodes[r]["lon"]] for r in refs],
                    }
                )
    used = {n for w in ways for n in w["nodes"]}
    source = {
        "source_url": URL,
        "retrieved_at_utc": datetime.fromtimestamp(
            raw.stat().st_mtime, UTC
        ).isoformat(),
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "nodes": [nodes[n] for n in sorted(used) if n in nodes],
        "ways": ways,
        "context": context,
    }
    SOURCE.write_text(
        json.dumps(source, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


def convert(source):
    nodes = {n["id"]: n for n in source["nodes"]}

    def inside(n):
        return BBOX[0] <= n["lat"] <= BBOX[2] and BBOX[1] <= n["lon"] <= BBOX[3]

    ways = []
    for w in source["ways"]:
        tags = w["tags"]
        if tags.get("foot") in RESTRICTED or (
            tags.get("access") in RESTRICTED
            and tags.get("foot") not in {"yes", "designated", "permissive"}
        ):
            continue
        # Crop at existing OSM vertices. Never create a fictitious intersection at the boundary.
        chunks, chunk = [], []
        for ref in w["nodes"]:
            if ref in nodes and inside(nodes[ref]):
                chunk.append(ref)
            else:
                if len(chunk) > 1:
                    chunks.append(chunk)
                chunk = []
        if len(chunk) > 1:
            chunks.append(chunk)
        for refs in chunks:
            ways.append({**w, "nodes": refs})
    usage = Counter(ref for w in ways for ref in set(w["nodes"]))
    intersections = {ref for ref, count in usage.items() if count > 1}
    intersections.update(ref for w in ways for ref in (w["nodes"][0], w["nodes"][-1]))
    projection = Transformer.from_crs("EPSG:4326", "EPSG:32719", always_xy=True)
    xy = {n: projection.transform(v["lon"], v["lat"]) for n, v in nodes.items()}
    edges = []
    for w in ways:
        refs = w["nodes"]
        begin = 0
        for i in range(1, len(refs)):
            if refs[i] not in intersections:
                continue
            segment = refs[begin : i + 1]
            begin = i
            if segment[0] == segment[-1]:
                continue
            length = sum(math.dist(xy[a], xy[b]) for a, b in zip(segment, segment[1:]))
            if length <= 0:
                continue
            base = {
                "id": f"W{w['id']}_{i}",
                "from": f"N{segment[0]}",
                "to": f"N{segment[-1]}",
                "length_m": length + 1e-7,
                "name": w["tags"].get("name", "Vía OSM sin nombre"),
                "osm_way_id": w["id"],
                "geometry": [[nodes[n]["lat"], nodes[n]["lon"]] for n in segment],
                "enabled": True,
                "occupancy_capacity_units": 12,
                "throughput_units_per_tick": 3,
                "background_occupancy_units": 0,
            }
            foot = w["tags"].get("oneway:foot")
            if foot not in {"-1", "reverse"} and w["tags"].get("foot:forward") != "no":
                edges.append({**base, "id": base["id"] + "F"})
            if (
                foot not in {"yes", "1", "true"}
                and w["tags"].get("foot:backward") != "no"
            ):
                edges.append(
                    {
                        **base,
                        "id": base["id"] + "R",
                        "from": base["to"],
                        "to": base["from"],
                        "geometry": list(reversed(base["geometry"])),
                    }
                )
    adjacency = {}
    for e in edges:
        adjacency.setdefault(e["from"], set()).add(e["to"])
        adjacency.setdefault(e["to"], set()).add(e["from"])
    components = []
    remaining = set(adjacency)
    while remaining:
        todo = [min(remaining)]
        component = set(todo)
        for n in todo:
            for nb in sorted(adjacency[n]):
                if nb not in component:
                    component.add(nb)
                    todo.append(nb)
        remaining -= component
        components.append(component)
    keep = max(components, key=lambda c: (len(c), min(c)))
    edges = [e for e in edges if e["from"] in keep and e["to"] in keep]
    labels = {ref: set() for ref in keep}
    for e in edges:
        labels[e["from"]].add(e["name"])
        labels[e["to"]].add(e["name"])
    output_nodes = []
    for ref in sorted(keep):
        osm_id = int(ref[1:])
        n = nodes[osm_id]
        output_nodes.append(
            {
                "id": ref,
                "label": " / ".join(sorted(labels[ref]))[:200],
                "x_m": xy[osm_id][0],
                "y_m": xy[osm_id][1],
                "lat": n["lat"],
                "lon": n["lon"],
                "osm_id": osm_id,
            }
        )
    # Choose real extreme vertices, without inventing landmarks or street positions.
    start = min(output_nodes, key=lambda n: n["x_m"] + n["y_m"])["id"]
    end = max(output_nodes, key=lambda n: n["x_m"] + n["y_m"])["id"]
    return Scenario.model_validate(
        {
            "id": "puno_centro",
            "schema_version": "1.1.0",
            "title": "Puno · laboratorio urbano",
            "description": "Sector del centro de Puno derivado de OpenStreetMap. Calles y geometría reales; grupos, cargas, tiempos y capacidades de simulación ficticios.",
            "source_type": "osm",
            "source_url": URL,
            "warning": WARNING,
            "units_per_group": 10,
            "default_origin": start,
            "default_destination": end,
            "simulation_params": {
                "tick_seconds": 10,
                "walking_speed_m_s": 1.25,
                "maximum_speed_m_s": 1.5,
                "congestion_alpha": 1.0,
                "congestion_beta": 2.0,
                "default_duration_ticks": 180,
                "default_seed": 42,
            },
            "nodes": output_nodes,
            "edges": edges,
            "demand_waves": [
                {"tick": 0, "origin": start, "destination": end, "units": 30}
            ],
            "provenance": {
                "attribution": source["attribution"],
                "license": "ODbL-1.0",
                "license_url": "https://www.openstreetmap.org/copyright",
                "retrieved_at_utc": source["retrieved_at_utc"],
                "source_sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
                "crs": "EPSG:32719",
                "bounds": BBOX,
                "method": "Filtro peatonal por etiquetas; recorte en vértices OSM; simplificación en intersecciones; componente débil mayor. Sentidos peatonales explícitos, sin inferirlos del oneway de automóviles. Longitud UTM sobre geometría completa.",
                "limitations": "Cobertura parcial, no validada en campo. Excluye accesos privados/restringidos y no modela restricciones condicionales, barreras ni relaciones complejas. Capacidades y demanda uniformes sintéticas, no deducidas de la cartografía.",
            },
        }
    )


def main():
    schema = Scenario.model_json_schema(by_alias=True)
    schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
    schema["properties"]["source_type"] = {"const": "osm"}
    schema["properties"]["schema_version"] = {"const": "1.1.0"}
    schema["required"] += [
        "source_url",
        "provenance",
        "default_origin",
        "default_destination",
    ]
    schema["$defs"]["Node"]["required"] += ["lat", "lon", "osm_id"]
    schema["$defs"]["Edge"]["required"] += ["geometry", "osm_way_id"]
    (ROOT / "data/schema/osm-scenario.schema.json").write_text(
        json.dumps(schema, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    save_source()
    source = json.loads(SOURCE.read_text(encoding="utf-8"))
    scenario = convert(source)
    dest = ROOT / "data/geographic"
    dest.mkdir(exist_ok=True)
    (dest / "puno_centro.json").write_text(
        scenario.model_dump_json(by_alias=True, indent=2, exclude_none=True),
        encoding="utf-8",
    )
    (ROOT / "frontend/public").mkdir(exist_ok=True)
    (ROOT / "frontend/public/puno-context.json").write_text(
        json.dumps(
            {"attribution": source["attribution"], "features": source["context"]},
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(
        f"Puno: {len(scenario.nodes)} nodos, {len(scenario.edges)} aristas. {scenario.default_origin} -> {scenario.default_destination}"
    )


if __name__ == "__main__":
    main()
