import "./Table.css";
import Card from "./Card";

function Table({ discard, currentColor, children }) {
  return (
    <div className="table">
      <div className="table-center">
        <div className="pile">
          <span className="pile-label">Draw</span>
          <Card faceDown />
        </div>

        <div className="pile">
          <span className="pile-label">Discard</span>
          {discard ? (
            <Card color={discard.color} value={discard.value} />
          ) : (
            <div className="empty-slot" />
          )}
          {currentColor && <div className={`colour-dot ${currentColor}`} />}
        </div>
      </div>

      <div className="table-seats">{children}</div>
    </div>
  );
}

export default Table;
