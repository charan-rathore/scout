import { useEffect, useRef, useState, type PointerEvent } from "react";
import { autopilot, newSnake, step, type Direction } from "../lib/snake";

const WIDTH = 12;
const HEIGHT = 20;
const CELL = 24;
const TICK_MS = 150;
const KEYS: Record<string, Direction> = {
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right",
};

/**
 * Something to do while the reel renders. It plays itself until the owner presses an arrow key or swipes.
 * With reduced motion it waits to be started.
 */
export function SnakeGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef(newSnake(WIDTH, HEIGHT));
  const wanted = useRef<Direction>("right");
  const steering = useRef(false);
  const swipe = useRef<{ x: number; y: number }>(undefined);
  const [running, setRunning] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);

  function draw() {
    const context = canvas.current?.getContext("2d");
    if (!context || !canvas.current) return;
    const colour = (name: string) => getComputedStyle(canvas.current!).getPropertyValue(name).trim();
    const { body, food } = game.current;
    context.clearRect(0, 0, WIDTH * CELL, HEIGHT * CELL);
    context.fillStyle = colour("--snake-food");
    context.beginPath();
    context.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL * 0.38, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = colour("--snake");
    body.forEach((cell, i) => {
      context.globalAlpha = i === 0 ? 1 : Math.max(0.45, 1 - i * 0.04);
      context.beginPath();
      context.roundRect(cell.x * CELL + 1.5, cell.y * CELL + 1.5, CELL - 3, CELL - 3, 7);
      context.fill();
    });
    context.globalAlpha = 1;
  }

  function steer(direction: Direction) {
    if (game.current.over) restart();
    steering.current = true;
    wanted.current = direction;
    setRunning(true);
  }

  function restart() {
    game.current = newSnake(WIDTH, HEIGHT);
    wanted.current = "right";
    setScore(0);
    setOver(false);
    setRunning(true);
    draw();
  }

  useEffect(draw, []);

  useEffect(() => {
    if (!running || over) return;
    const timer = setInterval(() => {
      const next = step(game.current, steering.current ? wanted.current : autopilot(game.current));
      game.current = next;
      draw();
      setScore(next.score);
      // left to itself it starts again; the owner's own game ends with a score
      if (next.over) {
        if (steering.current) setOver(true);
        else restart();
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [running, over]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const direction = KEYS[event.key];
      if (!direction || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, video, dialog")) return;
      event.preventDefault();
      steer(direction);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  function release(event: PointerEvent) {
    const from = swipe.current;
    swipe.current = undefined;
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) {
      if (over) restart();
      return;
    }
    steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
  }

  return (
    <div className="snake" onPointerDown={(event) => { swipe.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerUp={release}>
      <canvas ref={canvas} width={WIDTH * CELL} height={HEIGHT * CELL} role="img" aria-label="Snake game to play while your reel is made. Use the arrow keys or swipe." />
      <p className="snake-score">Score <b>{score}</b></p>
      <p className="snake-hint" aria-hidden="true"><span>Swipe to play</span><span>Arrow keys to play</span></p>
      {over && <button type="button" className="snake-again" onClick={restart}>Play again</button>}
      {!running && !over && <button type="button" className="snake-again" onClick={() => steer("right")}>Play snake</button>}
    </div>
  );
}
