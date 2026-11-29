interface StatsSample {
  at: string;
  savedByReuse: number;
  mode: "live" | "replay";
}

interface ReuseSample extends Omit<StatsSample, "at"> {
  at: number;
}

export function appendReuseSample(series: ReuseSample[], stats: StatsSample): ReuseSample[] {
  const at = Date.parse(stats.at);
  if (!Number.isFinite(at) || !Number.isSafeInteger(stats.savedByReuse) || stats.savedByReuse < 0) return series;

  const point = { at, savedByReuse: stats.savedByReuse, mode: stats.mode };
  const last = series.at(-1);
  if (!last || point.mode !== last.mode) return [point];
  if (point.at <= last.at) return series;
  if (point.savedByReuse < last.savedByReuse) return [point];
  return [...series.slice(-49), point];
}

export function reuseTrend(series: ReuseSample[], width: number, height: number) {
  const first = series[0];
  const last = series.at(-1);
  if (!first || !last) return [];
  const duration = last.at - first.at;
  const change = last.savedByReuse - first.savedByReuse;
  return series.map((sample) => ({
    x: duration ? (width * (sample.at - first.at)) / duration : width / 2,
    y: change ? height - (height * (sample.savedByReuse - first.savedByReuse)) / change : height / 2,
  }));
}
