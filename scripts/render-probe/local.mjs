// Run the probe on this machine with the local ffmpeg: node scripts/render-probe/local.mjs [seconds] [shots] [par]
process.env.FFMPEG_BIN ??= "ffmpeg";
const { probe } = await import("./handler.mjs");
const [seconds = 30, shots = 6, par = 0] = process.argv.slice(2).map(Number);
console.log(JSON.stringify(await probe({ seconds, shots, par: !!par }), null, 1));
