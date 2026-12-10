/* The snake game played while a reel renders. The board wraps at the edges, so only biting yourself ends it. */

export type Cell = { x: number; y: number };
export type Direction = "up" | "down" | "left" | "right";
export type Snake = { width: number; height: number; body: Cell[]; heading: Direction; food: Cell; score: number; over: boolean };

const MOVE: Record<Direction, Cell> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const OPPOSITE: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };
const DIRECTIONS = Object.keys(MOVE) as Direction[];

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;
const ahead = ({ width, height }: Snake, from: Cell, direction: Direction): Cell => ({
  x: (from.x + MOVE[direction].x + width) % width,
  y: (from.y + MOVE[direction].y + height) % height,
});

function freeCell(width: number, height: number, body: Cell[], random: () => number): Cell {
  const free: Cell[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) if (!body.some((cell) => same(cell, { x, y }))) free.push({ x, y });
  }
  return free[Math.floor(random() * free.length)] ?? body[0]!;
}

export function newSnake(width: number, height: number, random = Math.random): Snake {
  const y = Math.floor(height / 2);
  const body = [{ x: 3, y }, { x: 2, y }, { x: 1, y }];
  return { width, height, body, heading: "right", food: freeCell(width, height, body, random), score: 0, over: false };
}

/** One tick. Turning straight back on yourself is ignored. */
export function step(snake: Snake, wanted: Direction, random = Math.random): Snake {
  if (snake.over) return snake;
  const heading = wanted === OPPOSITE[snake.heading] ? snake.heading : wanted;
  const head = ahead(snake, snake.body[0]!, heading);
  const eating = same(head, snake.food);
  // the tail moves out of the way unless the snake is growing
  const rest = eating ? snake.body : snake.body.slice(0, -1);
  if (rest.some((cell) => same(cell, head))) return { ...snake, heading, over: true };
  const body = [head, ...rest];
  return {
    ...snake, heading, body,
    food: eating ? freeCell(snake.width, snake.height, body, random) : snake.food,
    score: snake.score + (eating ? 1 : 0),
  };
}

/** Heads for the food without biting itself, so the game plays on its own until the owner takes over. */
export function autopilot(snake: Snake): Direction {
  const away = (a: number, b: number, size: number) => Math.min(Math.abs(a - b), size - Math.abs(a - b));
  const safe = DIRECTIONS.filter((direction) => direction !== OPPOSITE[snake.heading]
    && !snake.body.slice(0, -1).some((cell) => same(cell, ahead(snake, snake.body[0]!, direction))));
  const distance = (direction: Direction) => {
    const next = ahead(snake, snake.body[0]!, direction);
    return away(next.x, snake.food.x, snake.width) + away(next.y, snake.food.y, snake.height);
  };
  return safe.sort((a, b) => distance(a) - distance(b))[0] ?? snake.heading;
}
