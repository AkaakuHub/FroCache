import { game, type Run, steerFlight } from './runner';

const keyResponse = 26;
const dragResponse = 42;

export class FlightControls {
  private x = 0;
  private y = 0;
  private dragX = 0;
  private dragY = 0;

  drag(x: number, y: number, width: number, height: number) {
    this.dragX += (game.flightDragX * x) / width;
    this.dragY -= (game.flightDragY * y) / height;
  }

  advance(run: Run, horizontal: number, vertical: number, seconds: number, pace: number) {
    const diagonal = Math.max(1, Math.hypot(horizontal, vertical));
    const targetX = (horizontal * game.flightSpeedX) / diagonal;
    const targetY = (vertical * game.flightSpeedY) / diagonal;
    const travelTime = seconds * pace;
    const turn = -Math.expm1(-keyResponse * travelTime);
    const dragTurn = -Math.expm1(-dragResponse * seconds);
    const x = targetX * travelTime + ((this.x - targetX) * turn) / keyResponse;
    const y = targetY * travelTime + ((this.y - targetY) * turn) / keyResponse;
    const dragX = this.dragX * dragTurn;
    const dragY = this.dragY * dragTurn;
    this.x += (targetX - this.x) * turn;
    this.y += (targetY - this.y) * turn;
    this.dragX -= dragX;
    this.dragY -= dragY;
    steerFlight(run, x + dragX, y + dragY);
    if (run.flightX === Math.sign(this.dragX) * 4.65) this.dragX = 0;
    if (run.flightY === Math.sign(this.dragY) * 2.7) this.dragY = 0;
  }

  reset() {
    this.x = this.y = this.dragX = this.dragY = 0;
  }
}
