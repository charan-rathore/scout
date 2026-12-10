import { describe, expect, it } from "vitest";
import { autopilot, newSnake, step, type Snake } from "../src/lib/snake";

const first = () => 0;

describe("the snake game shown while a reel renders", () => {
  it("moves forward, ignores a turn straight back, and wraps at the edge", () => {
    let snake = newSnake(6, 6, first);
    snake = step(snake, "left", first);
    expect(snake.body[0]).toEqual({ x: 4, y: 3 });
    snake = step(step(snake, "right", first), "right", first);
    expect(snake.body[0]).toEqual({ x: 0, y: 3 });
    expect(snake.over).toBe(false);
  });

  it("grows and scores when it eats, and puts the next food on an empty cell", () => {
    const hungry: Snake = { ...newSnake(8, 8, first), food: { x: 4, y: 4 } };
    const fed = step(hungry, "right", first);
    expect(fed.score).toBe(1);
    expect(fed.body).toHaveLength(4);
    expect(fed.body.some((cell) => cell.x === fed.food.x && cell.y === fed.food.y)).toBe(false);
  });

  it("ends when it bites itself", () => {
    const coiled: Snake = {
      ...newSnake(8, 8, first),
      body: [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 3 }, { x: 2, y: 3 }, { x: 1, y: 3 }],
      heading: "left",
    };
    expect(step(coiled, "down", first).over).toBe(true);
  });

  it("plays itself to the food", () => {
    let snake = newSnake(10, 10, () => 0.9);
    for (let i = 0; i < 40 && snake.score === 0; i += 1) snake = step(snake, autopilot(snake), () => 0.9);
    expect(snake.score).toBe(1);
    expect(snake.over).toBe(false);
  });
});
