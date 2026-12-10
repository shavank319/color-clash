import "./Logo.css";

const COLORS = ["red", "yellow", "green", "blue"];

function Logo({ text = "COLOR CLASH" }) {
  let colorIndex = 0;

  return (
    <div className="logo" aria-label={text}>
      {text.split("").map((letter, index) => {
        if (letter === " ") {
          return <span key={index} className="logo-space" />;
        }

        const color = COLORS[colorIndex % COLORS.length];
        colorIndex++;

        return (
          <span key={index} className={`logo-letter ${color}`}>
            {letter}
          </span>
        );
      })}
    </div>
  );
}

export default Logo;
