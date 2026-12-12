/** Odometer: each digit is a column of 0–9 that rolls to its value on a real spring (CSS linear() easing). */
export function Odometer({ value, go, delay = 0 }: { value: string; go: boolean; delay?: number }) {
  return (
    <span className="odo" aria-label={value}>
      {value.split("").map((ch, i) => {
        if (!/\d/.test(ch)) return <span key={i}>{ch}</span>;
        const d = Number(ch);
        return (
          <span key={i} className="odo-col" aria-hidden style={{ width: go && d === 1 ? "0.36em" : "0.52em" }}>
            <span className="odo-reel" style={{ transform: `translateY(${go ? -d * 10 : 0}%)`, transitionDelay: `${delay + i * 90}ms` }}>
              {Array.from({ length: 10 }, (_, k) => (
                <span key={k}>{k}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
