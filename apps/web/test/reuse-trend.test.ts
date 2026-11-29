import { describe, expect, it } from "vitest";
import { appendReuseSample, reuseTrend } from "../src/landing/reuse-trend";

const stamp = (offset: number) => new Date(1_700_000_000_000 + offset * 1000).toISOString();
const sample = (offset: number, savedByReuse: number, mode: "live" | "replay" = "replay") =>
  ({ at: stamp(offset), savedByReuse, mode });
const width = 180;
const height = 36;

describe("reuse trend", () => {
  it("handles no data, one observation and a flat series", () => {
    expect(reuseTrend([], width, height)).toEqual([]);
    const one = appendReuseSample([], sample(0, 0));
    expect(reuseTrend(one, width, height)).toEqual([{ x: width / 2, y: height / 2 }]);
    const two = appendReuseSample(one, sample(3, 0));
    expect(reuseTrend(two, width, height)).toEqual([{ x: 0, y: height / 2 }, { x: width, y: height / 2 }]);
  });

  it("keeps up to 50 observations and uses their actual timestamps", () => {
    let series: ReturnType<typeof appendReuseSample> = [];
    for (let i = 0; i < 53; i++) series = appendReuseSample(series, sample(i, i));
    expect(series).toHaveLength(50);
    expect(series.at(0)?.at).toBe(Date.parse(stamp(3)));

    const observed = [sample(0, 1), sample(1, 1), sample(4, 9)].reduce<ReturnType<typeof appendReuseSample>>(appendReuseSample, []);
    expect(reuseTrend(observed, width, height)).toEqual([
      { x: 0, y: height }, { x: width / 4, y: height }, { x: width, y: 0 },
    ]);
  });

  it("ignores duplicate or invalid observations and resets on mode or counter changes", () => {
    const series = appendReuseSample([], sample(0, 4));
    expect(appendReuseSample(series, sample(0, 5))).toBe(series);
    expect(appendReuseSample(series, { ...sample(3, 5), at: "bad" })).toBe(series);
    expect(appendReuseSample(series, sample(3, -1))).toBe(series);
    expect(appendReuseSample(series, sample(3, 7, "live"))).toHaveLength(1);
    expect(appendReuseSample(series, sample(3, 1))).toHaveLength(1);
  });
});
