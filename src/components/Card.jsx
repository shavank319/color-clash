import "./Card.css";

function Card({ color, value, faceDown = false, animate = false }) {
  if (faceDown) {
    return (
      <div className="card back">
        <div className="card-oval">
          <span className="card-value long">UNO</span>
        </div>
      </div>
    );
  }

  const labelClass =
    String(value).length > 1 ? "card-value long" : "card-value";

  return (
    <div className={`card ${color} ${animate ? "card-drop" : ""}`}>
      <span className="corner top-left">{value}</span>
      <div className="card-oval">
        <span className={labelClass}>{value}</span>
      </div>
      <span className="corner bottom-right">{value}</span>
    </div>
  );
}

export default Card;
