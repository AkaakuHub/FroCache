using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using UnityEngine;

namespace FroCache
{
    public sealed class Comparison : MonoBehaviour
    {
        private const string DefaultAvatar = "avatar-kohaku-summer";
        private static readonly (string Id, string Name)[] Avatars =
        {
            (DefaultAvatar, "こはく"),
            ("avatar-kohaku-winter", "こはく"),
            ("avatar-misaki-summer", "みさき"),
            ("avatar-misaki-winter", "みさき"),
            ("avatar-yuko-summer", "ゆうこ"),
            ("avatar-yuko-winter", "ゆうこ")
        };

        [Serializable]
        private sealed class Status
        {
            public string asset = DefaultAvatar;
            public string phase = "idle";
            public string message = "";
            public string sha256 = "";
            public long loaded;
            public int expected;
            public string avatar = "";
            public double transferBytes = -1;
            public double fetchMs;
            public double verifyMs;
            public double decodeMs;
            public double totalMs;
        }

        private readonly Status state = new();
        private CancellationTokenSource operation;
        private AvatarStage stage;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] private static extern void FroCacheReport(string json);
        [DllImport("__Internal")] private static extern void FroCacheGameReport(string json);
        private RunnerGamePanel webGame;
        private bool webPlaying;

        [Serializable]
        private sealed class GameStatus
        {
            public string phase;
            public int lives;
            public long cleared;
            public int[] queue;
        }

        [UnityEngine.Scripting.Preserve]
        public void SetHomeViewport(string viewport)
        {
            if (webPlaying) return;
            var view = JsonUtility.FromJson<HomeStageLayout.Viewport>(viewport);
            if (view != null && view.width > 0 && view.height > 0 && view.aspect > 0)
                stage.SetHomeViewport(view.ToUnityRect(), view.aspect);
        }

        [UnityEngine.Scripting.Preserve]
        public void OrbitAvatar(string degrees)
        {
            if (!webPlaying && float.TryParse(degrees, System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out var angle)) stage.OrbitHome(angle);
        }

        [UnityEngine.Scripting.Preserve]
        public void StartWebGame()
        {
            if (webPlaying || webGame == null || operation != null) return;
            webPlaying = true;
            stage.SetArenaBackdrop(true);
            webGame.Activate();
            ReportWebGame();
        }

        [UnityEngine.Scripting.Preserve]
        public void RestartWebGame()
        {
            if (!webPlaying) return;
            webGame.Begin();
            ReportWebGame();
        }

        [UnityEngine.Scripting.Preserve]
        public void StopWebGame()
        {
            if (!webPlaying) return;
            webPlaying = false;
            webGame.Suspend();
            stage.SetArenaBackdrop(false);
            ReportWebGame();
        }

        private void ReportWebGame()
        {
            var run = webGame.CurrentRun;
            FroCacheGameReport(JsonUtility.ToJson(new GameStatus
            {
                phase = !webPlaying ? "home" : webGame.Finished ? "result" : "live",
                lives = run.lives,
                cleared = run.cleared,
                queue = run.queue
            }));
        }

        private void OnGUI()
        {
            if (webPlaying) webGame.DrawWeb();
        }
#endif

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Bootstrap()
        {
            new GameObject("FroCache").AddComponent<Comparison>();
        }

        private void Awake()
        {
            stage = new AvatarStage(transform);
        }

        private void OnDestroy()
        {
            operation?.Cancel();
#if UNITY_WEBGL && !UNITY_EDITOR
            webGame?.Dispose();
            stage?.Dispose();
#else
            game?.Dispose();
            stage?.Dispose();
            Destroy(buttonFace);
            Destroy(dotFace);
            Destroy(departFace);
#endif
        }

        private void LateUpdate()
        {
            stage.SolveHairContact();
#if UNITY_WEBGL && !UNITY_EDITOR
            if (webPlaying)
            {
                var run = webGame.CurrentRun;
                int next = run.next;
                int lives = run.lives;
                bool finished = webGame.Finished;
                webGame.Tick(Time.unscaledDeltaTime);
                if (next != run.next || lives != run.lives || finished != webGame.Finished) ReportWebGame();
                return;
            }
#endif
#if !UNITY_WEBGL || UNITY_EDITOR
            if (game != null)
            {
                game.Tick(Time.unscaledDeltaTime);
                return;
            }
#endif
#if !UNITY_WEBGL || UNITY_EDITOR
            if (departureAt >= 0)
            {
                float progress = Mathf.Clamp01((Time.unscaledTime - departureAt) / DepartureDuration);
                stage.PlayDeparture(progress);
                if (progress >= 1)
                {
                    departureAt = -1;
                    stage.SetArenaBackdrop(true);
                    game = new RunnerGamePanel(stage, homeFont);
                }
                return;
            }
#endif
            stage.Fit();
        }

        [UnityEngine.Scripting.Preserve]
        public async void LoadAsset(string id)
        {
            if (operation != null || Array.FindIndex(Avatars, avatar => avatar.Id == id) < 0)
                return;
#if UNITY_WEBGL && !UNITY_EDITOR
            if (webPlaying) return;
#endif

            using var active = new CancellationTokenSource();
            operation = active;
            state.asset = id;
            state.loaded = 0;
            state.expected = 0;
            state.transferBytes = -1;
            state.sha256 = "";
            state.fetchMs = 0;
            state.verifyMs = 0;
            state.decodeMs = 0;
            state.totalMs = 0;
            SetPhase("loading");

            var started = Stopwatch.StartNew();
            try
            {
                var reading = await WholeAsset.Load(GetOrigin(), id, active.Token, (bytes, total) =>
                {
                    if ((ulong)state.loaded == bytes && state.expected == total)
                        return;
                    state.loaded = (long)bytes;
                    state.expected = total;
                    Report();
                });
                if (active.IsCancellationRequested)
                {
                    Destroy(reading.Scene);
                    active.Token.ThrowIfCancellationRequested();
                }

                stage.Show(reading.Scene);
#if UNITY_WEBGL && !UNITY_EDITOR
                if (webGame == null)
                {
                    await System.Threading.Tasks.Task.Yield();
                    webGame = new RunnerGamePanel(stage, Resources.Load<Font>("FroCacheJapanese"), activate: false);
                    webGame.WarmWeb();
                }
#endif
                state.avatar = id;
                state.sha256 = reading.Hash;
                state.loaded = reading.Bytes;
                state.fetchMs = reading.FetchMs;
                state.verifyMs = reading.VerifyMs;
                state.decodeMs = reading.DecodeMs;
                state.transferBytes = reading.TransferBytes;
                state.totalMs = started.Elapsed.TotalMilliseconds;
                SetPhase("ready");
            }
            catch (OperationCanceledException)
            {
                SetPhase("cancelled");
            }
            catch (Exception error)
            {
                SetPhase("error", error.Message);
                UnityEngine.Debug.LogException(error);
            }
            finally
            {
                operation = null;
            }
        }

        private static Uri GetOrigin()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            return new Uri(Application.absoluteURL);
#elif (UNITY_ANDROID || UNITY_IOS) && !UNITY_EDITOR
            return new Uri("https://frocache.akaaku.net");
#else
            return new Uri(Environment.GetEnvironmentVariable("FROCACHE_ORIGIN") ?? "http://127.0.0.1:4100");
#endif
        }

        private void SetPhase(string phase, string message = "")
        {
            state.phase = phase;
            state.message = message;
            Report();
        }

        private void Report()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            FroCacheReport(JsonUtility.ToJson(state));
#endif
        }

#if !UNITY_WEBGL || UNITY_EDITOR
        private const float DepartureDuration = 0.86f;
        private float departureAt = -1;
        private RunnerGamePanel game;
        private Font homeFont;
        private Texture2D[] portraits;
        private Texture2D buttonFace;
        private Texture2D dotFace;
        private GUIStyle homeButton;
        private GUIStyle departButton;
        private Texture2D departFace;
        private GUIStyle homeLabel;

        private void Start()
        {
            homeFont = Resources.Load<Font>("FroCacheJapanese");
            portraits = Array.ConvertAll(Avatars, item => Resources.Load<Texture2D>("Portraits/" + item.Id));
            LoadAsset(DefaultAvatar);
        }

        private void OnGUI()
        {
            if (game != null)
            {
                if (!game.Draw())
                {
                    game.Dispose();
                    game = null;
                    stage.SetArenaBackdrop(false);
                }
                return;
            }

            var scale = Mathf.Min(Screen.height / 760f, Screen.width / 960f);
            var previous = GUI.matrix;
            GUI.matrix = Matrix4x4.Scale(new Vector3(scale, scale, 1f));
            if (homeButton == null) CreateHomeStyles();
            DrawHome(Screen.width / scale);
            GUI.matrix = previous;
        }

        private void DrawHome(float width)
        {
            float exit = departureAt < 0 ? 0 : Mathf.Clamp01((Time.unscaledTime - departureAt) / DepartureDuration);
            float edge = width * 0.03f - width * exit * exit;
            Write(new Rect(edge, 24, 390, 52), "FROCACHE", 35, Color.black);
            Write(new Rect(edge, 730, 500, 22), "© Unity Technologies Japan/UCL", 13, Color.white);

            var avatar = Array.Find(Avatars, entry => entry.Id == state.avatar);
            Write(new Rect(edge, 233, 260, 90), avatar.Name ?? Avatars[0].Name, 56, Color.black);
            if (state.message.Length > 0)
                Write(new Rect(edge, 319, 280, 27), state.message, 14, Color.black);
            if (operation != null)
                DrawAvatarProgress(width * 0.55f, Screen.height * 0.46f / GUI.matrix.m00);

            GUI.enabled = operation == null;
            DrawAvatars(edge, 352);
            GUI.enabled = true;

            float right = width - edge;
            GUI.enabled = departureAt < 0 && operation == null && state.avatar.Length > 0;
            if (GUI.Button(new Rect(right - 190, 551, 190, 60), "ゲーム開始", departButton))
            {
                departureAt = Time.unscaledTime;
                stage.BeginDeparture();
            }
            GUI.enabled = true;
        }

        private void DrawAvatarProgress(float x, float y)
        {
            int percent = state.expected > 0 ? Mathf.Min(100, (int)(100 * state.loaded / state.expected)) : 0;
            var loading = state.expected == 0 ? "..." : percent < 100 ? $"{percent}%" : "GLB";
            var old = GUI.color;
            int current = Mathf.FloorToInt(Time.unscaledTime * 21) % 28;
            for (int index = 0; index < 28; index++)
            {
                float angle = index * 2 * Mathf.PI / 28;
                GUI.color = index == current ? RunnerGameScene.Gold : index * 100 < percent * 28 ? Color.black
                    : new Color32(162, 158, 150, 255);
                GUI.DrawTexture(new Rect(x + Mathf.Sin(angle) * 57f - 3, y - Mathf.Cos(angle) * 57f - 3, 6, 6), dotFace);
            }
            GUI.color = old;
            homeLabel.alignment = TextAnchor.MiddleCenter;
            Write(new Rect(x - 54, y - 26, 108, 52), loading, 34, Color.black);
            homeLabel.alignment = TextAnchor.MiddleLeft;
        }

        private void DrawAvatars(float x, float y)
        {
            for (int index = 0; index < Avatars.Length; index++)
            {
                var avatar = Avatars[index];
                var rect = new Rect(x + 56 * index, y, 50, 50);
                string uniform = avatar.Id.EndsWith("summer") ? "夏服" : "冬服";
                bool active = state.avatar == avatar.Id;
                if (GUI.Button(rect, new GUIContent("", avatar.Name + " " + uniform), active ? departButton : homeButton))
                    if (!active) LoadAsset(avatar.Id);
                GUI.DrawTexture(new Rect(rect.x + 5, rect.y + 5, 40, 40), portraits[index]);
            }
        }

        private void Write(Rect bounds, string text, int size, Color color)
        {
            homeLabel.fontSize = size;
            homeLabel.normal.textColor = color;
            GUI.Label(bounds, text, homeLabel);
        }

        private void CreateHomeStyles()
        {
            var border = new RectOffset(11, 11, 11, 11);
            buttonFace = RoundedFace(new Color32(35, 35, 35, 255), new Color32(255, 203, 70, 255));
            dotFace = RoundedFace(Color.white, Color.white);
            homeButton = new GUIStyle
            {
                alignment = TextAnchor.MiddleCenter, font = homeFont, fontSize = 17, border = border,
                normal = new GUIStyleState { background = buttonFace, textColor = Color.white },
                hover = new GUIStyleState { background = buttonFace, textColor = new Color32(255, 203, 70, 255) },
                active = new GUIStyleState { background = buttonFace, textColor = new Color32(255, 203, 70, 255) }
            };
            departFace = RoundedFace(new Color32(255, 203, 70, 255), new Color32(255, 240, 163, 255));
            departButton = new GUIStyle(homeButton) { fontSize = 20 };
            departButton.normal.background = departButton.hover.background = departButton.active.background = departFace;
            departButton.normal.textColor = departButton.hover.textColor = departButton.active.textColor = Color.black;
            homeLabel = new GUIStyle(GUI.skin.label) { font = homeFont, alignment = TextAnchor.MiddleLeft };
        }

#endif
        internal static Texture2D RoundedFace(Color32 fill, Color32 edge)
        {
            const int size = 32;
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, false) { hideFlags = HideFlags.HideAndDontSave };
            var pixels = new Color32[size * size];
            for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                var dx = Mathf.Max(0f, Mathf.Abs(x - 15.5f) - 6f);
                var dy = Mathf.Max(0f, Mathf.Abs(y - 15.5f) - 6f);
                var distance = Mathf.Sqrt(dx * dx + dy * dy);
                pixels[y * size + x] = distance > 9.5f ? new Color32(0, 0, 0, 0) : distance > 8.2f ? edge : fill;
            }
            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return texture;
        }
    }
}
