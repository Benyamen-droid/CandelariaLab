import json
from pathlib import Path

from jsonschema import Draft202012Validator

from ..core.domain import Scenario

DATA = Path(__file__).resolve().parents[3] / "data"
SCHEMA = json.loads((DATA / "schema/scenario.schema.json").read_text(encoding="utf-8"))
OSM_SCHEMA_PATH = DATA / "schema/osm-scenario.schema.json"


def catalog() -> dict[str, Scenario]:
    result = {}
    paths = sorted((DATA / "scenarios").glob("*.json")) + sorted(
        (DATA / "geographic").glob("*.json")
    )
    for path in paths:
        raw = json.loads(path.read_text(encoding="utf-8"))
        schema = (
            json.loads(OSM_SCHEMA_PATH.read_text(encoding="utf-8"))
            if raw.get("source_type") == "osm"
            else SCHEMA
        )
        Draft202012Validator(schema).validate(raw)
        scenario = Scenario.model_validate(raw)
        result[scenario.id] = scenario
    return result
