using System;
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;
using Object = UnityEngine.Object;

namespace FroCache
{
    internal sealed class RunnerGamePanel : IDisposable
    {
        private static readonly Color32 Dark = new Color32(27, 29, 24, 255);
        private static readonly CultureInfo ScoreCulture = CultureInfo.InvariantCulture;

        private enum Phase { Live, Result }

        private readonly RunnerGame game;
        private readonly RunnerGameScene scene;
        private readonly GUIStyle label, accent, button;
        private readonly Texture2D accentFace, buttonFace;
        private readonly Texture2D streaks = Resources.Load<Texture2D>("RunnerArt/streaks");
        private readonly Texture2D impact = Resources.Load<Texture2D>("RunnerArt/impact");
        private RunnerGame.Run run;
        private Phase phase;
        private int lane = 1;
        private readonly HashSet<KeyCode> held = new HashSet<KeyCode>();
        private Vector2 flightVelocity, dragFlight;
        private Vector2? drag;
        private bool dragUsed, dragFloating;
        private float hitAt = float.NegativeInfinity;

        public RunnerGamePanel(AvatarStage stage, Font font, bool activate = true)
        {
            game = RunnerGame.Load();
            run = new RunnerGame.Run(game);
            scene = new RunnerGameScene(game, stage);
            accentFace = Comparison.RoundedFace(RunnerGameScene.Gold, RunnerGameScene.Gold);
            buttonFace = Comparison.RoundedFace(Dark, new Color32(129, 117, 96, 255));
            label = new GUIStyle { font = font, alignment = TextAnchor.MiddleLeft };
            accent = MakeButton(font, accentFace, Dark);
            button = MakeButton(font, buttonFace, RunnerGameScene.Ivory);
            phase = Phase.Live;
            if (activate) Activate();
        }

        public RunnerGame.Run CurrentRun => run;
        public bool Finished => phase == Phase.Result;

        public void Activate()
        {
            scene.Activate();
            Begin();
        }

        public void Suspend() => scene.Suspend();

#if UNITY_WEBGL && !UNITY_EDITOR
        public void WarmWeb() => scene.Warm(run);
#endif

        public void DrawWeb()
        {
            if (phase == Phase.Live) HandleMove(Event.current);
            if (Event.current.type == EventType.Repaint) DrawEffects(Screen.width, Screen.height);
        }

        public void Tick(float delta)
        {
            if (phase != Phase.Live) return;
            if (!Application.isFocused)
            {
                held.Clear();
                flightVelocity = dragFlight = Vector2.zero;
                drag = null;
            }
            float seconds = Mathf.Min(delta, 0.25f);
            if (run.lives > 0 && game.InSpace(game.LapTime(run.elapsed)) && !run.IsFalling(game))
                Fly(seconds);
            else flightVelocity = dragFlight = Vector2.zero;
            int lives = run.lives;
            float fall = run.fellAt;
            lane = run.Advance(game, seconds * game.Pace(run), lane);
            if (fall != run.fellAt) lane = 1;
            else if (game.InSpace(game.LapTime(run.elapsed))) lane = Mathf.Clamp(lane, 0, 2);
            if (run.lives < lives) hitAt = Time.unscaledTime;
            if (run.Knockout(game) >= 1) phase = Phase.Result;
            scene.Draw(run, lane, phase == Phase.Live, seconds);
        }

        public void Begin()
        {
            run = new RunnerGame.Run(game);
            phase = Phase.Live;
            lane = 1;
            held.Clear();
            flightVelocity = dragFlight = Vector2.zero;
            drag = null;
            hitAt = float.NegativeInfinity;
            scene.Draw(run, lane, true, 0.25f);
        }

        public bool Draw()
        {
            var input = Event.current;
            if (input.type == EventType.KeyDown && input.keyCode == KeyCode.Escape) return false;
            if (phase == Phase.Live) HandleMove(input);

            var old = GUI.matrix;
            float scale = Mathf.Min(Screen.height / 760f, Screen.width / 960f);
            GUI.matrix = Matrix4x4.Scale(new Vector3(scale, scale, 1));
            float width = Screen.width / scale;
            float height = Screen.height / scale;
            if (input.type == EventType.Repaint) DrawEffects(width, height);
            bool stay = !GUI.Button(new Rect(26, 22, 48, 48), "←", button);

            GUI.DrawTexture(new Rect(width - 110, 22, 84, 40), buttonFace);
            string lives = new string('◆', run.lives) + new string('◇', 3 - run.lives);
            Write(new Rect(width - 110, 22, 84, 40), lives, 19, RunnerGameScene.Gold, TextAnchor.MiddleCenter);

            if (phase == Phase.Live)
            {
                string count = Format(run.cleared);
                float countWidth = Mathf.Max(45, 24 + count.Length * 22);
                var countRect = new Rect((width - countWidth) / 2, 17, countWidth, 49);
                GUI.DrawTexture(countRect, buttonFace);
                Write(countRect, count, 43, RunnerGameScene.Ivory, TextAnchor.MiddleCenter);
                const float queueWidth = 220;
                float queueLeft = (width - queueWidth) / 2;
                GUI.DrawTexture(new Rect(queueLeft, 73, queueWidth, 64), buttonFace);
                float left = queueLeft + 6;
                for (int index = 0; index < run.queue.Length; index++)
                {
                    float size = index == 0 ? 54 : 46;
                    var slot = new Rect(left, 105 - size / 2, size, size);
                    if (index == 0) GUI.DrawTexture(slot, accentFace);
                    slot = new Rect(slot.x + 2, slot.y + 2, slot.width - 4, slot.height - 4);
                    GUI.DrawTexture(slot, buttonFace);
                    GUI.DrawTexture(slot, scene.Symbol(run.queue[index]));
                    left += size + 5;
                }
            }

            if (phase == Phase.Result) DrawResults(width, height);

            GUI.matrix = old;
            return stay;
        }

        private void HandleMove(Event input)
        {
            if (input.type == EventType.KeyDown || input.type == EventType.KeyUp)
            {
                int x = 0, y = 0;
                switch (input.keyCode)
                {
                    case KeyCode.LeftArrow: case KeyCode.A: x = -1; break;
                    case KeyCode.RightArrow: case KeyCode.D: x = 1; break;
                    case KeyCode.UpArrow: case KeyCode.W: y = 1; break;
                    case KeyCode.DownArrow: case KeyCode.S: y = -1; break;
                    default: return;
                }
                if (input.type == EventType.KeyUp) held.Remove(input.keyCode);
                else if (held.Add(input.keyCode) && !game.InSpace(game.LapTime(run.elapsed)))
                {
                    if (x != 0) Move(x);
                    else Arm(y > 0 ? RunnerGame.Jump : RunnerGame.Slide);
                }
                input.Use();
            }
            if (input.type == EventType.MouseDown && input.button == 0)
            {
                drag = input.mousePosition;
                dragFloating = game.InSpace(game.LapTime(run.elapsed));
                dragUsed = false;
            }
            if (input.rawType == EventType.MouseUp) drag = null;
            if (input.type != EventType.MouseDrag || !drag.HasValue || run.lives == 0 || run.IsFalling(game)) return;
            bool floating = game.InSpace(game.LapTime(run.elapsed));
            if (dragFloating != floating)
            {
                dragFloating = floating;
                drag = input.mousePosition;
                dragUsed = false;
                return;
            }
            var distance = input.mousePosition - drag.Value;
            if (floating)
            {
                dragFlight += new Vector2(game.flightDragX * distance.x / Screen.width, -game.flightDragY * distance.y / Screen.height);
                drag = input.mousePosition;
                input.Use();
                return;
            }
            if (dragUsed || Mathf.Max(Mathf.Abs(distance.x), Mathf.Abs(distance.y)) < game.swipeThreshold) return;
            if (Mathf.Abs(distance.x) >= Mathf.Abs(distance.y)) Move(distance.x < 0 ? -1 : 1);
            else Arm(distance.y < 0 ? RunnerGame.Jump : RunnerGame.Slide);
            dragUsed = true;
            input.Use();
        }

        private int Held(KeyCode first, KeyCode second) => held.Contains(first) || held.Contains(second) ? 1 : 0;

        private void Fly(float seconds)
        {
            int x = Held(KeyCode.D, KeyCode.RightArrow) - Held(KeyCode.A, KeyCode.LeftArrow);
            int y = Held(KeyCode.W, KeyCode.UpArrow) - Held(KeyCode.S, KeyCode.DownArrow);
            float diagonal = Mathf.Max(1, Mathf.Sqrt(x * x + y * y));
            var target = new Vector2(x * game.flightSpeedX, y * game.flightSpeedY) / diagonal;
            float travelTime = seconds * game.Pace(run);
            float turn = 1 - Mathf.Exp(-26 * travelTime);
            var dragStep = dragFlight * (1 - Mathf.Exp(-42 * seconds));
            var movement = target * travelTime + (flightVelocity - target) * (turn / 26) + dragStep;
            flightVelocity = Vector2.LerpUnclamped(flightVelocity, target, turn);
            dragFlight -= dragStep;
            run.Steer(movement.x, movement.y);
            if (run.flightX == Mathf.Sign(dragFlight.x) * 4.65f) dragFlight.x = 0;
            if (run.flightY == Mathf.Sign(dragFlight.y) * 2.7f) dragFlight.y = 0;
        }

        private void Move(int direction)
        {
            if (run.lives == 0 || run.IsFalling(game)) return;
            lane = Mathf.Clamp(lane + direction, -1, 3);
        }

        private void Arm(int posture)
        {
            if (run.lives == 0 || run.IsFalling(game)) return;
            run.action = posture;
        }

        private void DrawEffects(float width, float height)
        {
            float now = Time.unscaledTime;
            var original = GUI.color;
            if (phase == Phase.Live && run.lives > 0)
            {
                for (int layer = 0; layer < 2; layer++)
                {
                    float step = Mathf.Repeat(now / 0.95f + layer * 0.5f, 1);
                    float weight = Mathf.Min(Mathf.Clamp01(step / 0.34f) * 0.70f,
                        Mathf.Clamp01((1 - step) / 0.27f) * 0.70f);
                    float zoom = Mathf.Lerp(0.87f, 1.27f, step);
                    GUI.color = new Color(1, 1, 1, weight);
                    if (layer == 1) GUIUtility.ScaleAroundPivot(new Vector2(-1, 1), new Vector2(width / 2, 0));
                    GUI.DrawTexture(new Rect(width * (1 - zoom) / 2, height * (1 - zoom) * 0.47f,
                        width * zoom, height * zoom), streaks);
                    if (layer == 1) GUIUtility.ScaleAroundPivot(new Vector2(-1, 1), new Vector2(width / 2, 0));
                }
            }
            if (run.lives == 0)
            {
                float progress = run.Knockout(game);
                Bar(new Rect(0, 0, width, height), new Color(0.05f, 0.026f, 0.018f,
                    0.19f * Mathf.SmoothStep(0, 1, progress * 4)));
            }
            float strength = 1 - Mathf.Clamp01((now - hitAt - 0.076f) / 0.344f);
            if (strength > 0)
            {
                GUI.color = new Color(1, 1, 1, strength);
                GUI.DrawTexture(new Rect(0, 0, width, height), impact);
            }
            GUI.color = original;
        }

        private void DrawResults(float width, float height)
        {
            string count = Format(run.cleared);
            float top = height * 0.14f;
            float half = Mathf.Max(55, Mathf.Min(230, count.Length * 28));
            var number = new Rect(0, top, width, 105);
            int size = Mathf.Min(110, 650 / count.Length);
            Write(new Rect(0, top + 6, width, 105), count, size, Dark, TextAnchor.MiddleCenter);
            Write(number, count, size, RunnerGameScene.Ivory, TextAnchor.MiddleCenter);
            Bar(new Rect(width / 2 - half - 60, top + 54, 52, 6), RunnerGameScene.Gold);
            Bar(new Rect(width / 2 + half + 8, top + 54, 52, 6), RunnerGameScene.Gold);
            if (GUI.Button(new Rect(width / 2 - 154, top + 120, 150, 52), "もう一度", accent)) Begin();
            if (GUI.Button(new Rect(width / 2 + 4, top + 120, 150, 52), "Xで共有", button))
            {
                string text = $"FroCache「{game.title}」で{Format(run.cleared)}回突破！ #FroCache";
                Application.OpenURL("https://twitter.com/intent/tweet?text=" + Uri.EscapeDataString(text) + "&url=https%3A%2F%2Ffrocache.akaaku.net%2F");
            }
        }

        private static string Format(long value) => value.ToString("N0", ScoreCulture);

        private void Write(Rect rect, string content, int size, Color color, TextAnchor alignment = TextAnchor.MiddleLeft)
        {
            label.fontSize = size;
            label.alignment = alignment;
            label.normal.textColor = color;
            GUI.Label(rect, content, label);
        }

        private static void Bar(Rect bounds, Color color)
        {
            var old = GUI.color;
            GUI.color = color;
            GUI.DrawTexture(bounds, Texture2D.whiteTexture);
            GUI.color = old;
        }

        private static GUIStyle MakeButton(Font font, Texture2D face, Color color) => new GUIStyle
        {
            font = font, fontSize = 17, alignment = TextAnchor.MiddleCenter,
            border = new RectOffset(11, 11, 11, 11),
            normal = new GUIStyleState { background = face, textColor = color },
            hover = new GUIStyleState { background = face, textColor = color },
            active = new GUIStyleState { background = face, textColor = color }
        };

        public void Dispose()
        {
            scene.Dispose();
            Object.Destroy(accentFace);
            Object.Destroy(buttonFace);
        }
    }
}
