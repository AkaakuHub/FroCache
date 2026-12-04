using System;
using UnityEngine;

namespace FroCache
{
    [Serializable]
    internal sealed class RunnerGame
    {
        public const int Jump = 1;
        public const int Slide = 2;

        [Serializable]
        public sealed class Row
        {
            public float at;
            public int[] postures;
        }

        [Serializable]
        public sealed class Crack
        {
            public float a, b, from, to, width;
        }

        public string title;
        public float duration, laneWidth, viewDistance, speed, poseLead, poseTail;
        public float dayDuration, nightDuration, daylightBlend, nightSightStart, nightSight;
        public float swipeThreshold, laneResponse, positionResponse;
        public float refugeOffset, refugeHalfWidth, fallDuration, knockoutDuration;
        public float forkStart, forkEnd, spaceStart, spaceEnd, flightRadius, flightApproach;
        public float flightSpeedX, flightSpeedY, flightDragX, flightDragY;
        public float cameraHeight, cameraDistance, cameraTargetY, cameraTargetZ, cameraFov;
        public int comboSpeedLimit, speedUnlockAt;
        public float comboSpeedPerGate;
        public float speedPerClearAfterUnlock;
        public Row[] rows;
        public Crack[] refugeCracks;

        private float phase;

        public static RunnerGame Load()
        {
            var game = JsonUtility.FromJson<RunnerGame>(Resources.Load<TextAsset>("Runner").text);
            game.phase = UnityEngine.Random.value * Mathf.PI * 2;
            return game;
        }
        public float Travel(float elapsed) => speed * elapsed;
        public float LapTime(float elapsed) => elapsed % duration;
        public float Pace(Run run) => 1 + Mathf.Min(run.combo, comboSpeedLimit) * comboSpeedPerGate
            + Mathf.Max(0, run.cleared - speedUnlockAt) * speedPerClearAfterUnlock;
        public float OrbitRadius(int lap) => flightRadius - Mathf.Min(0.38f, lap * 0.12f);
        public int RefugePanel(int gate, int lane) => gate < 0 ? -1 : (gate % rows.Length) * 2 + (lane > 2 ? 1 : 0);
        public int RefugeWarning(Run run, int lane) => run.refugeStreak == 0 || InSpace(rows[run.next % rows.Length].at)
            ? -1 : RefugePanel(run.next, lane == -1 || lane == 3 ? lane : run.strainedLane);
        public float Daylight(float time)
        {
            float period = dayDuration + nightDuration;
            float phase = time % period;
            return Mathf.Max(1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(dayDuration - daylightBlend, dayDuration, phase)),
                Mathf.SmoothStep(0, 1, Mathf.InverseLerp(period - daylightBlend, period, phase)));
        }

        public int Posture(int row, int lane, int lap)
        {
            if (row % 2 == 0 || InSpace(rows[row].at)) return 0;
            int authored = rows[row].postures[lane];
            return authored > 0 || lap == 0 ? authored : (row * 2 + lane) % 6 < Mathf.Min(lap, 4) ? 1 + (row + lane) % 2 : 0;
        }
        public float LanePosition(int lane) => lane < 0 ? -refugeOffset : lane > 2 ? refugeOffset : lane - 1;
        private float GateTime(int index) => rows[index % rows.Length].at + (index / rows.Length) * duration;
        public bool InSpace(float at) => at >= spaceStart && at < spaceEnd;
        private static float Ramp(float value) => Mathf.SmoothStep(0, 1, Mathf.Clamp01(value));
        public float Split(float distance) => Ramp((distance - Travel(forkStart) + 15) / 24)
            * Ramp((Travel(forkEnd) + 4 - distance) / 26);
        public Vector3 Path(float distance, float lane)
        {
            float slope = 2 * Mathf.PI / Travel(duration);
            float angle = distance * slope;
            float a = angle * 3 + phase, b = angle * 7 - phase;
            float c = angle * 4 + phase * 0.7f, d = angle * 9 + phase;
            float x = 6.8f * (Mathf.Sin(a) - Mathf.Sin(phase)) + 2.1f * (Mathf.Sin(b) - Mathf.Sin(-phase));
            float y = 5.3f * (Mathf.Sin(c) - Mathf.Sin(phase * 0.7f)) + 1.7f * (Mathf.Sin(d) - Mathf.Sin(phase));
            float dx = slope * (20.4f * Mathf.Cos(a) + 14.7f * Mathf.Cos(b));
            float dy = slope * (21.2f * Mathf.Cos(c) + 15.3f * Mathf.Cos(d));
            float roll = 0.24f * Mathf.Sin(angle * 5 - phase) + Split(distance);
            float right = 1 / Mathf.Sqrt(1 + dx * dx);
            float up = right / Mathf.Sqrt(1 + dx * dx + dy * dy);
            float across = Mathf.Cos(roll) * right, raised = Mathf.Sin(roll) * up;
            float offset = lane * laneWidth;
            return new Vector3(x + offset * (across - dx * dy * raised),
                y + offset * (1 + dx * dx) * raised,
                offset * (dx * across + dy * raised));
        }

        public static Vector2 Star(int row, int lane) => new Vector2((lane - 1) * 2.8f + 0.4f * Mathf.Sin(row * 2 + lane),
            ((row + lane) % 3 - 1) * 1.8f);

        private int FlightLane(int row, float x, float y, int lap)
        {
            int nearest = -1;
            float radius = OrbitRadius(lap) - 0.08f;
            float best = radius * radius;
            var avatar = new Vector2(x, y);
            for (int lane = 0; lane < 3; lane++)
            {
                float squared = (Star(row, lane) - avatar).sqrMagnitude;
                if (squared >= best) continue;
                nearest = lane;
                best = squared;
            }
            return nearest;
        }

        public int FlightLandingLane(float x, float y)
        {
            float distance = Travel(spaceEnd);
            var center = Path(distance, 0);
            var air = new Vector2(x, y);
            int nearest = 1;
            float best = air.sqrMagnitude;
            for (int lane = 0; lane <= 2; lane += 2)
            {
                Vector2 offset = Path(distance, lane - 1) - center;
                float squared = (offset - air).sqrMagnitude;
                if (squared >= best) continue;
                nearest = lane;
                best = squared;
            }
            return nearest;
        }

        private static bool Allows(int required, int action) => required == 0 || required == action;

        public (float Lift, float Slide) Pose(Run run)
        {
            bool ahead = GateTime(run.next) - run.elapsed <= poseLead && run.action > 0;
            if (!ahead && run.next == 0) return (0, 0);
            float at = GateTime(ahead ? run.next : run.next - 1);
            int action = ahead ? run.action : run.lastAction;
            float phase = Mathf.Max(0, 1 - Mathf.Abs(run.elapsed - at) / (ahead ? poseLead : poseTail));
            return (action == Jump ? 1.18f * Mathf.Sin(phase * Mathf.PI / 2) : 0, action == Slide ? phase : 0);
        }

        public sealed class Run
        {
            public float elapsed, flightX, flightY;
            public int combo, lives = 3, refugeStreak, fellLane = 1, strainedLane = 1;
            public int fellGate = -1;
            public float fellAt = float.NegativeInfinity;
            public bool protectedGate;
            public readonly int[][] gates;
            public readonly int[] queue = new int[4];
            private uint random;
            public int next, action, lastAction;
            public int cleared;
            public Run(RunnerGame game)
            {
                random = (uint)UnityEngine.Random.Range(1, int.MaxValue);
                gates = new int[game.rows.Length][];
                for (int row = 0; row < gates.Length; row++)
                {
                    var order = gates[row] = new[] { 0, 1, 2 };
                    for (int tail = 2; tail > 0; tail--)
                    {
                        int other = Next(tail + 1);
                        (order[tail], order[other]) = (order[other], order[tail]);
                    }
                }
                for (int index = 0; index < queue.Length; index++) queue[index] = Next(3);
            }

            private int Next(int size)
            {
                random ^= random << 13;
                random ^= random >> 17;
                random ^= random << 5;
                return (int)(random % (uint)size);
            }

            public void Steer(float x, float y)
            {
                flightX = Mathf.Clamp(flightX + x, -4.65f, 4.65f);
                flightY = Mathf.Clamp(flightY + y, -2.7f, 2.7f);
            }

            public bool IsFalling(RunnerGame game) => elapsed - fellAt < game.fallDuration;

            public float Knockout(RunnerGame game)
                => lives > 0 ? 0 : Mathf.Min(1, (elapsed - game.GateTime(next - 1)) / game.knockoutDuration);

            public float CourseTime(RunnerGame game)
            {
                if (lives > 0 || fellAt == game.GateTime(next - 1)) return elapsed;
                float end = game.GateTime(next - 1);
                return end + 0.34f * (1 - Mathf.Exp(-5 * (elapsed - end)));
            }

            public (bool Active, int Lane, float Lift, bool Visible) Recovery(RunnerGame game)
            {
                float t = (elapsed - fellAt) / game.fallDuration;
                bool terminal = lives == 0 && fellAt == game.GateTime(next - 1);
                if (t >= 1) return (false, 1, 0, !terminal && (!protectedGate || Mathf.FloorToInt(t * 7) % 2 == 0));
                bool drop = t < 0.4f;
                float lift = drop ? -6 * Mathf.Pow(t / 0.4f, 2) : 4 * Mathf.Pow((1 - t) / 0.6f, 2);
                return (true, drop || terminal ? fellLane : 1, lift, drop || (!terminal && Mathf.FloorToInt(t * 12) % 2 == 0));
            }

            public int Advance(RunnerGame game, float seconds, int selectedLane)
            {
                if (lives == 0)
                {
                    if (Knockout(game) < 1) elapsed += seconds;
                    return selectedLane;
                }
                float previous = game.LapTime(elapsed);
                elapsed += seconds;
                if (previous < game.spaceStart && game.LapTime(elapsed) >= game.spaceStart)
                {
                    float distance = game.Travel(game.spaceStart);
                    var center = game.Path(distance, 0);
                    var entry = game.Path(distance, game.LanePosition(selectedLane));
                    flightX = entry.x - center.x;
                    flightY = entry.y - center.y;
                    refugeStreak = 0;
                }
                if (game.InSpace(previous) && game.LapTime(elapsed) >= game.spaceEnd)
                    selectedLane = game.FlightLandingLane(flightX, flightY);
                while (lives > 0 && game.GateTime(next) <= elapsed)
                {
                    int lap = next / game.rows.Length;
                    int index = next++ % game.rows.Length;
                    var row = game.rows[index];
                    bool floating = game.InSpace(row.at);
                    int lane = floating ? game.FlightLane(index, flightX, flightY, lap) : selectedLane;
                    int posture = floating ? 0 : action;
                    if (protectedGate) protectedGate = false;
                    else if (floating && lane < 0) combo = 0;
                    else if (!floating && (lane < 0 || lane > 2))
                    {
                        strainedLane = lane;
                        if (++refugeStreak == 2)
                        {
                            combo = 0;
                            lives--;
                            fellLane = lane;
                            fellGate = next - 1;
                            fellAt = game.GateTime(fellGate);
                            refugeStreak = 0;
                            protectedGate = lives > 0;
                            selectedLane = 1;
                        }
                    }
                    else if (lane >= 0 && (floating || Allows(game.Posture(index, lane, lap), posture)) && gates[index][lane] == queue[0])
                    {
                        refugeStreak = 0;
                        combo++;
                        cleared++;
                        Array.Copy(queue, 1, queue, 0, queue.Length - 1);
                        queue[queue.Length - 1] = Next(3);
                    }
                    else { refugeStreak = 0; combo = 0; lives--; }
                    lastAction = posture;
                    action = 0;
                }
                return selectedLane;
            }
        }
    }
}
