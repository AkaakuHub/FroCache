using System;
using System.Collections.Generic;
using UnityEngine;
using Object = UnityEngine.Object;

namespace FroCache
{
    internal sealed class RunnerGameScene : IDisposable
    {
        internal static readonly Color32 Gold = new Color32(255, 203, 70, 255);
        internal static readonly Color32 Ivory = new Color32(244, 242, 235, 255);
        internal static readonly Color32 Orange = new Color32(255, 152, 123, 255);
        private static readonly Color32 Ink = new Color32(23, 23, 23, 255);
        private static readonly Color32 Stone = new Color32(229, 219, 191, 255);
        private static readonly Color32 Brass = new Color32(177, 139, 81, 255);
        private CameraClearFlags homeClear;
        private Color homeBackground;

        private readonly RunnerGame game;
        private readonly AvatarStage stage;
        private readonly Camera camera;
        private Rect homeRect;
        private Vector3 homePosition;
        private Quaternion homeRotation;
        private float homeFov, homeFar, homeAspect;
        private bool enabled;
        private readonly Transform root;
        private readonly Mesh cube, ringMesh, ringArc;
        private readonly Dictionary<Color32, Mesh> arch = new Dictionary<Color32, Mesh>();
        private readonly Material boardPaint;
        private readonly RunnerCourse course;
        private readonly RunnerRefuges refuges;
        private readonly Transform[] rows;
        private readonly Dictionary<Color32, Material> paints = new Dictionary<Color32, Material>();
        private float x, y, cameraX, cameraY;

        private sealed class Portal
        {
            public MeshRenderer Paint;
            public Transform Root, Ring, Hurdle, Beam;
            public Transform[] Arcs;
            public Vector3 Origin;
            public Quaternion Floor;
            public bool Falling;
        }

        private readonly Portal[,] portals;
        private readonly Mesh glyph;
        private readonly Texture2D[] glyphs;
        private readonly Material[] glyphPaint;
        private RunnerGame.Run layout;
        private float lateral, lateralVelocity;
        private float lightTime;
        private Vector3 look;
        private Vector2 framing;
        public Texture2D Symbol(int index) => glyphs[index];

        public RunnerGameScene(RunnerGame game, AvatarStage stage)
        {
            this.game = game;
            this.stage = stage;
            camera = stage.Camera;
            var prototype = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube = prototype.GetComponent<MeshFilter>().sharedMesh;
            Object.Destroy(prototype);
            boardPaint = new Material(Resources.Load<Shader>("CourseCel"))
            {
                mainTexture = Resources.Load<Texture2D>("RunnerArt/board")
            };
            boardPaint.SetFloat("_Accent", 0.22f);
            BuildArch();
            var ringPieces = new CombineInstance[24];
            for (int segment = 0; segment < ringPieces.Length; segment++)
            {
                float angle = segment * Mathf.PI / 12;
                ringPieces[segment] = CubePiece(0.44f, 0.14f, 0.13f, Mathf.Cos(angle) * game.flightRadius,
                    Mathf.Sin(angle) * game.flightRadius, 90 - angle * Mathf.Rad2Deg);
            }
            ringMesh = new Mesh();
            ringMesh.CombineMeshes(ringPieces);
            var arcPieces = new CombineInstance[8];
            Array.Copy(ringPieces, arcPieces, arcPieces.Length);
            ringArc = new Mesh();
            ringArc.CombineMeshes(arcPieces);
            root = new GameObject("Runway").transform;
            root.gameObject.SetActive(false);
            course = new RunnerCourse(game, root);
            refuges = new RunnerRefuges(game, root, course.Samples);
            portals = new Portal[game.rows.Length, 3];
            glyph = new Mesh
            {
                vertices = new[] { new Vector3(-0.775f, -0.775f), new Vector3(0.775f, -0.775f),
                    new Vector3(0.775f, 0.775f), new Vector3(-0.775f, 0.775f) },
                uv = new[] { Vector2.zero, Vector2.right, Vector2.one, Vector2.up },
                triangles = new[] { 0, 1, 2, 0, 2, 3 }
            };
            glyphs = Array.ConvertAll(new[] { "circle", "triangle", "square" }, name => Resources.Load<Texture2D>("RunnerArt/" + name));
            glyphPaint = new Material[3];
            for (int i = 0; i < glyphPaint.Length; i++)
            {
                glyphPaint[i] = new Material(boardPaint.shader) { mainTexture = glyphs[i] };
                glyphPaint[i].SetFloat("_Accent", 1);
            }
            rows = new Transform[game.rows.Length];
            for (int index = 0; index < rows.Length; index++) rows[index] = BuildRow(index);
        }

        public void Activate()
        {
            enabled = true;
            homeRect = camera.rect;
            homePosition = camera.transform.position;
            homeRotation = camera.transform.rotation;
            homeFov = camera.fieldOfView;
            homeAspect = camera.aspect;
            homeFar = camera.farClipPlane;
            homeClear = camera.clearFlags;
            homeBackground = camera.backgroundColor;
            stage.CaptureRunnerEntrance();
            cameraY = game.cameraHeight;
            look = new Vector3(0, game.cameraTargetY, game.cameraTargetZ);
            camera.rect = new Rect(0, 0, 1, 1);
            camera.ResetAspect();
            camera.fieldOfView = game.cameraFov;
            camera.farClipPlane = game.viewDistance + game.cameraDistance + 12;
            camera.transform.position = new Vector3(0, game.cameraHeight, game.cameraDistance);
            camera.transform.LookAt(new Vector3(0, game.cameraTargetY, game.cameraTargetZ));
            stage.BeginRunner();
            root.gameObject.SetActive(true);
        }

#if UNITY_WEBGL && !UNITY_EDITOR
        public void Warm(RunnerGame.Run run)
        {
            float aspect = (float)Screen.width / Mathf.Max(1, Screen.height);
            var target = RenderTexture.GetTemporary(
                Mathf.Max(1, Mathf.RoundToInt(96 * Mathf.Min(1, aspect))),
                Mathf.Max(1, Mathf.RoundToInt(96 * Mathf.Min(1, 1 / aspect))), 24);
            try
            {
                stage.SetArenaBackdrop(true);
                Activate();
                Draw(run, 1, true, 0);
                stage.RenderArenaTo(target);
            }
            finally
            {
                Suspend();
                stage.SetArenaBackdrop(false);
                RenderTexture.ReleaseTemporary(target);
            }
        }
#endif

        public void Draw(RunnerGame.Run run, int lane, bool active, float delta)
        {
            float fov = 2 * Mathf.Atan(Mathf.Tan(game.cameraFov * Mathf.Deg2Rad / 2) *
                Mathf.Max(1, 1.09f / camera.aspect)) * Mathf.Rad2Deg;
            if (!Mathf.Approximately(camera.fieldOfView, fov)) camera.fieldOfView = fov;
            if (layout != run)
            {
                layout = run;
                lateral = lateralVelocity = 0;
                x = y = cameraX = lightTime = 0;
                cameraY = game.cameraHeight;
                framing = Vector2.zero;
                look = new Vector3(0, game.cameraTargetY, game.cameraTargetZ);
                for (int index = 0; index < rows.Length; index++)
                    for (int laneIndex = 0; laneIndex < 3; laneIndex++)
                    {
                        int symbol = run.gates[index][laneIndex];
                        var portal = portals[index, laneIndex];
                        portal.Paint.sharedMaterial = glyphPaint[symbol];
                    }
            }
            float elapsed = run.CourseTime(game);
            if (active) lightTime += delta;
            float daylight = game.Daylight(lightTime);
            float time = game.LapTime(elapsed);
            float distance = game.Travel(time);
            float cycle = game.Travel(game.duration);
            int lap = Mathf.FloorToInt(elapsed / game.duration);
            bool floating = game.InSpace(time);
            course.Draw(distance, floating);
            camera.clearFlags = floating ? CameraClearFlags.SolidColor : homeClear;
            camera.backgroundColor = floating ? new Color32(17, 18, 27, 255) : homeBackground;
            float visibility = Mathf.Lerp(game.nightSight - game.cameraDistance + 6, game.viewDistance, daylight);
            refuges.Draw(run, lane, distance, daylight, visibility);
            DrawGates(run, lap, distance, cycle, visibility);

            var recovery = run.Recovery(game);
            float approach = floating ? Mathf.SmoothStep(0, 1,
                Mathf.InverseLerp(game.spaceEnd - game.flightApproach, game.spaceEnd, time)) : 0;
            int landing = approach > 0 ? game.FlightLandingLane(run.flightX, run.flightY) : lane;
            float laneTarget = game.LanePosition(recovery.Active ? recovery.Lane : landing);
            float offset = lateral - laneTarget;
            float response = game.laneResponse;
            float decay = Mathf.Exp(-response * delta);
            float slope = lateralVelocity + response * offset;
            lateral = recovery.Active ? laneTarget : laneTarget + (offset + slope * delta) * decay;
            lateralVelocity = recovery.Active ? 0 : (lateralVelocity - response * slope * delta) * decay;
            var center = game.Path(distance, 0);
            var ground = game.Path(distance, floating ? laneTarget : lateral);
            float target = floating ? Mathf.Lerp(center.x + run.flightX, ground.x, approach) : ground.x;
            x = recovery.Active || floating ? target : Mathf.Lerp(x, target, 1 - Mathf.Exp(-game.positionResponse * delta));
            y = floating ? Mathf.Lerp(center.y + run.flightY, ground.y, approach) : Mathf.Lerp(y, ground.y, 1 - Mathf.Exp(-game.positionResponse * delta));
            var stance = floating ? (Lift: 0f, Slide: 0f) : game.Pose(run);
            float progress = run.Knockout(game);
            float fall = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(0.14f, 0.67f, progress));
            float stumble = Mathf.Sin(Mathf.PI * Mathf.Min(1, progress / 0.42f));
            float angle = lightTime * 2 * Mathf.PI / (game.dayDuration + game.nightDuration);
            stage.MoveArenaBackdrop(elapsed, cameraX, daylight, angle, Mathf.Lerp(game.nightSightStart, game.viewDistance, daylight),
                Mathf.Lerp(game.nightSight, game.viewDistance + 20, daylight));
            float sway = stage.DrawRefugeSweat(elapsed, active && run.refugeStreak == 1 && lane == run.strainedLane && run.lives > 0);
            float contact = floating ? Mathf.Max(approach, 1 - Mathf.SmoothStep(0, 1,
                Mathf.InverseLerp(game.spaceStart, game.spaceStart + 0.24f, time))) : 1;
            var floor = contact > 0 ? Quaternion.Slerp(Quaternion.identity, FloorRotation(distance), contact) : Quaternion.identity;
            float avatarZ = ground.z * (floating ? approach : 1);
            stage.PoseRunner(x, avatarZ, floor, Mathf.Clamp((x - target) * 0.082f, -0.18f, 0.18f) + sway,
                y + stance.Lift + recovery.Lift, stance.Slide, active, 1.37f * game.Pace(run), recovery.Visible, fall, stumble);
            stage.SupportRunnerOnFloor(new Vector3(-ground.x, ground.y, ground.z), floor,
                run.lives == 0 && !floating && !recovery.Active);
            FollowCamera(distance, center, avatarZ, contact, recovery.Active, delta);
        }

        private void FollowCamera(float distance, Vector3 center, float avatarZ, float contact, bool recovering, float delta)
        {
            var ahead = game.Path(distance + 15, 0);
            float follow = 1 - Mathf.Exp(-Mathf.Lerp(12, 5, contact) * delta);
            cameraX = Mathf.Lerp(cameraX, center.x + (x - center.x) * Mathf.Lerp(0.68f, 0.78f, contact), follow);
            cameraY = Mathf.Lerp(cameraY, game.cameraHeight + Mathf.Lerp(center.y, y, Mathf.Lerp(0.65f, 1, contact)) * 0.83f, follow);
            camera.transform.position = new Vector3(-cameraX, cameraY + FloorLift(distance), game.cameraDistance);
            float lookY = game.cameraTargetY + center.y + Mathf.Clamp(ahead.y - center.y, -2.25f, 2.25f) * 0.48f
                + (y - center.y) * 0.65f;
            look = Vector3.Lerp(look, new Vector3(-cameraX - Mathf.Clamp(ahead.x - center.x, -3.4f, 3.4f) * Mathf.Lerp(0.22f, 0.43f, contact),
                lookY, game.cameraTargetZ), 1 - Mathf.Exp(-7 * delta));
            camera.transform.LookAt(look);
            float reframe = 1 - Mathf.Exp(-24 * delta);
            if (recovering)
                framing *= 1 - reframe;
            else
            {
                var body = camera.WorldToViewportPoint(new Vector3(-x, y + 1.18f, avatarZ));
                float vertical = Mathf.Tan(camera.fieldOfView * Mathf.Deg2Rad * 0.5f);
                float horizontal = vertical * camera.aspect;
                float yaw = Mathf.Atan((body.x - Mathf.Clamp(body.x, 0.165f, 0.835f)) * 2 * horizontal);
                float pitch = -Mathf.Atan((body.y - Mathf.Clamp(body.y, 0.18f, 0.82f)) * 2 * vertical);
                float yawMargin = horizontal * 0.18f, pitchMargin = vertical * 0.18f;
                framing.x = Mathf.Clamp(Mathf.Lerp(framing.x, pitch, reframe), pitch - pitchMargin, pitch + pitchMargin);
                framing.y = Mathf.Clamp(Mathf.Lerp(framing.y, yaw, reframe), yaw - yawMargin, yaw + yawMargin);
            }
            camera.transform.Rotate(framing.x * Mathf.Rad2Deg, framing.y * Mathf.Rad2Deg, 0);
            stage.BlendRunnerEntrance(lightTime);
        }

        private float FloorLift(float distance)
        {
            float rear = distance - game.cameraDistance;
            float shoulder = game.refugeOffset + game.refugeHalfWidth;
            float reach = shoulder * game.laneWidth;
            float start = game.Travel(game.spaceStart) + reach;
            float end = game.Travel(game.spaceEnd) - reach;
            float gap = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(start, start + game.cameraDistance, rear))
                * (1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(end - game.cameraDistance, end, rear)));
            if (gap == 1) return 0;
            var center = game.Path(rear, 0);
            var edge = game.Path(rear, shoulder);
            var ahead = game.Path(rear + 0.08f, 0);
            // Project the bank edge along the course tangent to the camera's Z plane.
            float shift = edge.z / 0.08f;
            float across = Mathf.Clamp((cameraX - center.x) / (edge.x - center.x + (ahead.x - center.x) * shift), -1, 1);
            float floor = center.y + across * (edge.y - center.y + (ahead.y - center.y) * shift);
            float lift = floor + 2 - cameraY;
            float blend = Mathf.Clamp01(lift);
            return (Mathf.Max(0, lift - 1) + blend * blend * 0.5f) * (1 - gap);
        }

        private float GateTime(int index) => game.rows[index % rows.Length].at + (index / rows.Length) * game.duration;

        private void DrawGates(RunnerGame.Run run, int lap, float distance, float cycle, float visibility)
        {
            int passed = run.next - 1;
            float collapse = passed < 0 ? 1 : (run.elapsed - GateTime(passed)) / 0.34f;
            bool collapsing = collapse >= 0 && collapse < 1 && (passed == 0 || run.fellAt != GateTime(passed - 1));
            for (int index = 0; index < rows.Length; index++)
            {
                bool falling = collapsing && passed % rows.Length == index;
                float z = distance - game.Travel(game.rows[index].at);
                int level = falling ? passed / rows.Length : lap + (z >= 0 ? 1 : 0);
                z += (lap - level) * cycle;
                int gateIndex = level * rows.Length + index;
                bool visible = falling || (z > -visibility && z < 0 && !(run.protectedGate && gateIndex == run.next));
                rows[index].gameObject.SetActive(visible);
                if (!visible) continue;
                rows[index].localPosition = new Vector3(0, 0, z);
                float lean = falling ? Mathf.Min(1, collapse * 3) : 0;
                float fall = falling ? collapse * collapse : 0;
                for (int lane = 0; lane < 3; lane++)
                {
                    var portal = portals[index, lane];
                    bool changed = falling != portal.Falling;
                    if (falling || changed)
                    {
                        portal.Falling = falling;
                        float direction = lane == 0 ? 1 : -1;
                        var offset = new Vector3(0.66f * direction * fall, -2.65f * fall, 0);
                        var tilt = Quaternion.Euler(0.52f * fall * Mathf.Rad2Deg, 0,
                            direction * (0.18f * lean + 0.95f * fall) * Mathf.Rad2Deg);
                        portal.Root.SetLocalPositionAndRotation(portal.Origin + portal.Floor * offset, portal.Floor * tilt);
                        portal.Root.localScale = Vector3.one * (1 - fall);
                        portal.Paint.transform.SetLocalPositionAndRotation(
                            new Vector3(0.85f * direction * fall, (portal.Ring != null ? 0 : 2.18f) - 0.8f * fall, 0.5f),
                            Quaternion.Euler(0, 0, -0.7f * direction * fall * Mathf.Rad2Deg));
                    }
                    if (portal.Ring != null)
                    {
                        float scale = game.OrbitRadius(level) / game.flightRadius;
                        if (changed) portal.Ring.gameObject.SetActive(!falling);
                        portal.Ring.localScale = Vector3.one * scale;
                        if (!falling && !changed) continue;
                        for (int section = 0; section < portal.Arcs.Length; section++)
                        {
                            var arc = portal.Arcs[section];
                            if (changed) arc.gameObject.SetActive(falling);
                            if (!falling) continue;
                            float angle = section * 2 * Mathf.PI / 3;
                            float outward = 0.38f * lean + 2.4f * fall;
                            arc.localScale = Vector3.one * scale;
                            arc.SetLocalPositionAndRotation(
                                new Vector3(-Mathf.Cos(angle + Mathf.PI / 3) * outward,
                                    Mathf.Sin(angle + Mathf.PI / 3) * outward, -0.48f * section * fall),
                                Quaternion.Euler(0, 0, -(angle + (section - 1) * fall * 0.48f) * Mathf.Rad2Deg));
                        }
                        continue;
                    }
                    int posture = game.Posture(index, lane, level);
                    portal.Hurdle.gameObject.SetActive(posture == RunnerGame.Jump);
                    portal.Beam.gameObject.SetActive(posture == RunnerGame.Slide);
                }
            }
        }

        private Vector3 GateAnchor(int index, int lane)
        {
            var row = game.rows[index];
            bool floating = game.InSpace(row.at);
            var point = game.Path(game.Travel(row.at), floating ? 0 : lane - 1);
            if (!floating) return point;
            var star = RunnerGame.Star(index, lane);
            return new Vector3(point.x + star.x, point.y + star.y + 1.05f, 0);
        }

        private Quaternion FloorRotation(float distance)
        {
            var left = game.Path(distance, -0.42f);
            var right = game.Path(distance, 0.42f);
            var behind = game.Path(distance - 0.08f, 0);
            var ahead = game.Path(distance + 0.08f, 0);
            var across = new Vector3(right.x - left.x, left.y - right.y, left.z - right.z).normalized;
            var along = new Vector3(behind.x - ahead.x, ahead.y - behind.y, -0.16f);
            var up = Vector3.Cross(across, along).normalized;
            return Quaternion.LookRotation(Vector3.Cross(across, up), up);
        }

        private CombineInstance CubePiece(float w, float h, float d, float x, float y, float angle = 0)
            => new CombineInstance
            {
                mesh = cube,
                transform = Matrix4x4.TRS(new Vector3(-x, y, 0), Quaternion.Euler(0, 0, angle), new Vector3(w, h, d))
            };

        private void BuildArch()
        {
            var feet = new List<CombineInstance>();
            var frame = new List<CombineInstance>();
            var trim = new List<CombineInstance>();
            foreach (int side in new[] { -1, 1 })
            {
                float x = side * 1.15f;
                feet.Add(CubePiece(0.52f, 0.18f, 0.78f, x, 0.09f));
                frame.Add(CubePiece(0.32f, 1.78f, 0.59f, x, 1.03f));
                trim.Add(CubePiece(0.4f, 0.075f, 0.63f, x, 1.88f));
            }
            for (int piece = 0; piece < 7; piece++)
            {
                float angle = Mathf.PI * (piece + 0.5f) / 7;
                (piece == 3 ? trim : frame).Add(CubePiece(0.54f, 0.33f, 0.58f,
                    1.15f * Mathf.Cos(angle), 1.87f + 1.15f * Mathf.Sin(angle), 90 - angle * Mathf.Rad2Deg));
            }
            arch[Ink] = new Mesh();
            arch[Ink].CombineMeshes(feet.ToArray());
            arch[Stone] = new Mesh();
            arch[Stone].CombineMeshes(frame.ToArray());
            arch[Brass] = new Mesh();
            arch[Brass].CombineMeshes(trim.ToArray());
        }

        private Transform BuildRow(int index)
        {
            var row = game.rows[index];
            var group = Group("Portals");
            for (int lane = 0; lane < 3; lane++)
            {
                var point = GateAnchor(index, lane);
                var stone = new GameObject("Arch").transform;
                stone.SetParent(group, false);
                stone.localPosition = new Vector3(-point.x, point.y, point.z);
                bool floating = game.InSpace(row.at);
                stone.localRotation = floating ? Quaternion.identity : FloorRotation(game.Travel(row.at));
                var portal = portals[index, lane] = new Portal
                {
                    Root = stone, Origin = stone.localPosition, Floor = stone.localRotation
                };
                var glyph = new GameObject("Carved symbol");
                glyph.transform.SetParent(stone, false);
                glyph.transform.localPosition = new Vector3(0, floating ? 0 : 2.18f, 0.5f);
                glyph.AddComponent<MeshFilter>().sharedMesh = this.glyph;
                portal.Paint = glyph.AddComponent<MeshRenderer>();
                portal.Paint.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                if (floating)
                {
                    portal.Ring = Mount(stone, "Orbit ring", ringMesh, Paint(Brass));
                    portal.Arcs = new Transform[3];
                    for (int section = 0; section < portal.Arcs.Length; section++)
                    {
                        portal.Arcs[section] = Mount(stone, "Orbit arc", ringArc, Paint(Brass));
                        portal.Arcs[section].gameObject.SetActive(false);
                    }
                    continue;
                }
                foreach (var part in arch)
                    Mount(stone, "Arch frame", part.Value, Paint(part.Key));
                portal.Hurdle = Board(stone, 0.69f, 0.345f);
                portal.Beam = Board(stone, 0.54f, 1.415f);
            }
            return group;
        }

        private Transform Group(string name)
        {
            var value = new GameObject(name).transform;
            value.SetParent(root, false);
            return value;
        }
        private static Transform Mount(Transform parent, string name, Mesh mesh, Material paint)
        {
            var value = new GameObject(name);
            value.transform.SetParent(parent, false);
            value.AddComponent<MeshFilter>().sharedMesh = mesh;
            value.AddComponent<MeshRenderer>().sharedMaterial = paint;
            return value.transform;
        }

        private Transform Board(Transform parent, float height, float y)
        {
            var board = Mount(parent, "Wooden board", cube, boardPaint);
            board.localScale = new Vector3(2.48f, height, 0.52f);
            board.localPosition = new Vector3(0, y, 0.06f);
            return board;
        }

        private Material Paint(Color32 color)
        {
            if (paints.TryGetValue(color, out var paint)) return paint;
            paint = new Material(Resources.Load<Shader>("CourseCel")) { color = color };
            paints.Add(color, paint);
            return paint;
        }

        public void Suspend()
        {
            if (!enabled) return;
            enabled = false;
            root.gameObject.SetActive(false);
            if (camera != null)
            {
                camera.rect = homeRect;
                camera.aspect = homeAspect;
                camera.transform.SetPositionAndRotation(homePosition, homeRotation);
                camera.fieldOfView = homeFov;
                camera.farClipPlane = homeFar;
                camera.clearFlags = homeClear;
                camera.backgroundColor = homeBackground;
                stage.EndRunner();
            }
        }

        public void Dispose()
        {
            Suspend();
            course.Dispose();
            refuges.Dispose();
            Object.Destroy(root.gameObject);
            Object.Destroy(glyph);
            Object.Destroy(ringMesh);
            Object.Destroy(ringArc);
            Object.Destroy(boardPaint);
            foreach (var mesh in arch.Values) Object.Destroy(mesh);
            foreach (var paint in glyphPaint) Object.Destroy(paint);
            foreach (var paint in paints.Values) Object.Destroy(paint);
        }
    }
}
