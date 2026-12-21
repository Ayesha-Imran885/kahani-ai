// Layered parallax scene: floating islands, castles, towers, balloon, birds.
// Each layer is separate so you can swap in final art later. --dx/--dy = parallax strength.
const stars = Array.from({ length: 36 }, (_, i) => ({ x: (i * 53) % 100, y: (i * 29) % 50, s: 2 + (i % 3), d: (i % 7) * 0.4 }));
const rays = Array.from({ length: 12 }, (_, i) => <rect key={i} x="-5" y="-92" width="10" height="28" rx="5" fill="#FFD84D" transform={`rotate(${i * 30})`} />);
const fcol = ["#FF6B8B", "#FFC93C", "#FFFFFF", "#9B6BFF"];

const Island = ({ x, y, s = 1, roof = "#7A4DE0" }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-120 0 Q0 -26 120 0 Q104 44 44 80 Q12 116 0 130 Q-12 116 -44 80 Q-104 44 -120 0Z" fill="#8A6A4F" />
    <path d="M-120 0 Q0 -32 120 0 Q0 24 -120 0Z" fill="#7ED36B" />
    <rect x="-40" y="-72" width="26" height="72" fill="#F6E9FF" />
    <path d="M-46 -72 L-27 -118 L-8 -72Z" fill={roof} />
    <rect x="-14" y="-50" width="40" height="50" fill="#FFF3E0" />
    <rect x="26" y="-84" width="26" height="84" fill="#F6E9FF" />
    <path d="M20 -84 L39 -132 L58 -84Z" fill={roof} />
    <rect x="-4" y="-22" width="18" height="22" rx="9" fill="#7A4DE0" />
    <circle cx="-27" cy="-48" r="6" fill="#FFE27A" />
  </g>
);

const Tower = ({ flip }) => (
  <g transform={flip ? "translate(1440 0) scale(-1 1)" : ""}>
    <g transform="translate(-30 340)">
      <rect width="210" height="560" fill="#A5744B" />
      <path d="M-24 0 L105 -170 L234 0Z" fill="#7A4DE0" />
      <rect x="62" y="40" width="86" height="120" rx="43" fill="#FFE27A" />
      {[0, 1, 2].map((i) => <rect key={i} x="20" y={200 + i * 100} width="170" height="12" fill="#6B4630" />)}
      {["#FF6B8B", "#2FBF85", "#FFC93C", "#6EC6FF", "#9B6BFF", "#FF9A5C"].map((c, i) => <rect key={i} x={26 + i * 26} y={150 + (i % 2) * 6 + 40} width="20" height={46 - (i % 2) * 6} fill={c} />)}
    </g>
  </g>
);

export default function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="layer" style={{ "--dx": -4, "--dy": -3 }}>
        <div className="day-only sun"><svg viewBox="-100 -100 200 200"><g className="rays">{rays}</g><circle r="46" fill="#FFD84D" /></svg></div>
        <div className="night-only moon"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="#FFF3D6" /><circle cx="36" cy="40" r="7" fill="#EBD7A6" /><circle cx="62" cy="62" r="9" fill="#EBD7A6" /></svg></div>
        {stars.map((s, i) => <i key={i} className="star night-only" style={{ left: s.x + "%", top: s.y + "%", width: s.s, height: s.s, animationDelay: s.d + "s" }} />)}
        <i className="shoot night-only" />
      </div>

      <div className="layer" style={{ "--dx": -10, "--dy": -4 }}>
        <div className="cloud" style={{ top: "14%", left: "6%", "--w": "220px" }} />
        <div className="cloud c2" style={{ top: "30%", left: "62%", "--w": "260px" }} />
        <div className="cloud c3" style={{ top: "9%", left: "40%", "--w": "150px" }} />
        <svg className="bird" viewBox="0 0 40 24" style={{ top: "22%" }}><path d="M2 12 Q10 0 20 12 Q30 0 38 12 Q30 8 20 18 Q10 8 2 12Z" fill="#3E8EF0" /></svg>
        <div className="balloon" style={{ left: "24%", top: "30%" }}>
          <svg viewBox="0 0 60 90"><ellipse cx="30" cy="28" rx="24" ry="28" fill="#FF6B8B" /><path d="M30 0 Q12 28 30 56 Q48 28 30 0Z" fill="#FFD84D" /><path d="M16 50 L24 70 M44 50 L36 70" stroke="#6B4630" strokeWidth="2" /><rect x="22" y="70" width="16" height="12" rx="3" fill="#A5744B" /></svg>
        </div>
      </div>

      <div className="layer bottom dim" style={{ "--dx": -16, "--dy": -4 }}>
        <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice">
          <Island x={330} y={300} s={0.8} /><Island x={760} y={250} s={0.55} roof="#FF6B8B" />
          <Island x={1120} y={330} s={0.9} roof="#2FBF85" /><Island x={620} y={470} s={0.4} />
        </svg>
      </div>

      <div className="layer bottom dim" style={{ "--dx": -28, "--dy": -6 }}>
        <svg viewBox="0 0 1440 900" preserveAspectRatio="xMinYMax slice"><Tower /></svg>
        <svg viewBox="0 0 1440 900" preserveAspectRatio="xMaxYMax slice"><Tower flip /></svg>
      </div>

      <div className="layer bottom dim" style={{ "--dx": -46, "--dy": -10 }}>
        <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice">
          <path d="M0 800 Q360 730 720 790 T1440 770 V900 H0Z" fill="#59C57D" />
          <path d="M0 850 Q400 810 800 850 T1440 840 V900 H0Z" fill="#3FAE6A" />
          {[70, 200, 330, 520, 700, 900, 1060, 1200, 1340].map((x, i) => (
            <g key={x} transform={`translate(${x} ${838 + (i % 3) * 14})`}>
              <path d="M0 0 V26" stroke="#2C8A52" strokeWidth="4" /><circle r="9" fill={fcol[i % 4]} /><circle r="3" fill="#FFC93C" />
            </g>
          ))}
        </svg>
      </div>

      {Array.from({ length: 9 }, (_, i) => <i key={i} className="fly night-only" style={{ left: 8 + i * 10 + "%", bottom: 12 + (i % 4) * 6 + "%", animationDelay: i * 0.7 + "s" }} />)}
    </div>
  );
}