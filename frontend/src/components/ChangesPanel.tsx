import type { Edge, Node } from "../model/types";
import { Icon } from "./Icon";
type Props = {
  closed: Edge[];
  closedNodes?: Node[];
  onReopenNode?: (id: string) => void;
  disabled: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onReopen: (id: string) => void;
  onReopenAll: () => void;
  onSelect: (id: string) => void;
};
export function ChangesPanel({
  closed,
  closedNodes = [],
  onReopenNode,
  disabled,
  canUndo,
  onUndo,
  onReopen,
  onReopenAll,
  onSelect,
}: Props) {
  const total = closed.length + closedNodes.length;
  return (
    <section className="changes-panel" aria-label="Tramos cerrados">
      <div className="dock-title">
        <div>
          <span className="dock-eyebrow">ESTADO DEL EXPERIMENTO</span>
          <h2>
            Cierres activos <b>{total}</b>
          </h2>
        </div>
        <Icon name="changes" />
      </div>
      <p className="dock-copy">
        Estos cambios solo afectan a la simulación. Puedes revertirlos en
        cualquier momento.
      </p>
      <div className="change-actions">
        <button disabled={disabled || !canUndo} onClick={onUndo}>
          <Icon name="undo" size={15} />
          Deshacer
        </button>
        <button disabled={disabled || total === 0} onClick={onReopenAll}>
          Reabrir todos
        </button>
      </div>
      {total ? (
        <ul className="closure-list">
          {closedNodes.map((node) => (
            <li key={node.id}>
              <div className="closure-symbol">
                <Icon name="crossing" size={19} />
              </div>
              <div className="closure-description">
                <span>CRUCE CERRADO EN EL MODELO</span>
                <strong>{node.label}</strong>
                <small>Ninguna ruta puede atravesar esta intersección</small>
              </div>
              <button
                className="reopen-street"
                disabled={disabled}
                aria-label={`Reabrir cruce ${node.label} ${node.id}`}
                onClick={() => onReopenNode?.(node.id)}
              >
                <Icon name="undo" size={14} />
                Reabrir
              </button>
            </li>
          ))}
          {closed.map((edge) => (
            <li key={edge.id}>
              <div className="closure-symbol">
                <Icon name="street" size={19} />
              </div>
              <div className="closure-description">
                <span>CERRADO EN EL MODELO</span>
                <button
                  className="street-link"
                  onClick={() => onSelect(edge.id)}
                >
                  {edge.name ?? edge.id}
                </button>
                <small>
                  {Math.round(edge.length_m)} m · cierre del experimento ·
                  bloquea sus cruces
                </small>
              </div>
              <button
                className="reopen-street"
                disabled={disabled}
                aria-label={`Reabrir ${edge.name ?? edge.id} ${edge.id}`}
                onClick={() => onReopen(edge.id)}
              >
                <Icon name="undo" size={14} />
                Reabrir
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="no-closures">
          <span>
            <Icon name="check" size={24} />
          </span>
          <strong>No hay tramos cerrados</strong>
          <p>
            Elige «Cerrar tramo» y pulsa una calle, o «Cerrar cruce» y pulsa una
            intersección. Aquí aparecerá su botón para reabrirla.
          </p>
        </div>
      )}
      <div className="closure-tip">
        <Icon name="help" size={15} />
        <span>
          También puedes pulsar otra vez el mismo tramo rojo para reabrirlo.
        </span>
      </div>
    </section>
  );
}
