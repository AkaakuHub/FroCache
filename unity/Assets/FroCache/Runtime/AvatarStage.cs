using UnityEngine;

namespace FroCache
{
    internal sealed class AvatarStage
    {
        private const string Standing = "Standing@loop";
        private readonly HomeStageLayout layout = HomeStageLayout.Load();
        private readonly Vector3 homeLook;
        private float orbitPending;
        private readonly Transform holder;
        private readonly Transform turntable;
        private readonly Camera camera;
        private readonly Light light;
        private HairContact hair;
        private readonly Camera backdrop;
        private readonly Material field;
        private readonly Transform runner;
        private RunnerSweat sweat;
        private bool moving, runnerVisible;
        private float departureYaw;
        private Vector3 departureCenter;
        private float departureHeight;
        private Quaternion departureRotation;
        private Renderer[] runnerRenderers;
        private Bounds fallenBounds;
        private bool hasFallenBounds;
        private float homeShadowDistance;
        private ShadowResolution homeShadowResolution;
        private bool homeFog;
        private FogMode homeFogMode;
        private Color homeFogColor;
        private float homeFogStart, homeFogEnd;
        private readonly UnityEngine.Rendering.CommandBuffer fieldDraw;
        private GameObject avatar;
        public AvatarStage(Transform root)
        {
            holder = new GameObject("Avatar stand").transform;
            turntable = new GameObject("Home turntable").transform;
            turntable.SetParent(root, false);
            holder.SetParent(turntable, false);
            runner = new GameObject("Runner").transform;
            runner.SetParent(root, false);

            camera = new GameObject("Stage camera").AddComponent<Camera>();
            camera.transform.SetParent(root, false);
            homeLook = layout.ToUnityPoint(layout.target);
            camera.transform.position = layout.ToUnityPoint(layout.camera);
            camera.transform.LookAt(homeLook);
            camera.fieldOfView = layout.landscapeFov;
            camera.renderingPath = RenderingPath.Forward;
            camera.allowHDR = false;
            camera.allowMSAA = false;
            camera.clearFlags = CameraClearFlags.SolidColor;
            light = new GameObject("Stage key").AddComponent<Light>();
            light.transform.SetParent(root, false);
            light.transform.rotation = Quaternion.LookRotation(new Vector3(0.34f, -0.62f, -0.83f));
            light.type = LightType.Directional;
            light.intensity = 1;
#if !UNITY_WEBGL || UNITY_EDITOR
            camera.rect = new Rect(0.24f, 0.11f, 0.62f, 0.86f);
#endif
            camera.clearFlags = CameraClearFlags.Depth;
            camera.depth = 1;
            backdrop = new GameObject("Home field camera").AddComponent<Camera>();
            backdrop.transform.SetParent(root, false);
            backdrop.cullingMask = 0;
            backdrop.clearFlags = CameraClearFlags.SolidColor;
            backdrop.renderingPath = RenderingPath.Forward;
            backdrop.allowHDR = false;
            backdrop.allowMSAA = false;
            field = new Material(Resources.Load<Shader>("HomeField"));
            fieldDraw = new UnityEngine.Rendering.CommandBuffer { name = "Draw home field" };
            fieldDraw.Blit(Texture2D.blackTexture, UnityEngine.Rendering.BuiltinRenderTextureType.CameraTarget, field);
#if UNITY_WEBGL && !UNITY_EDITOR
            backdrop.backgroundColor = Color.clear;
#else
            backdrop.AddCommandBuffer(UnityEngine.Rendering.CameraEvent.BeforeForwardOpaque, fieldDraw);
#endif
        }

        public Camera Camera => camera;

        public void SetArenaBackdrop(bool enabled)
        {
            field.SetFloat("_Arena", enabled ? 1 : 0);
#if UNITY_WEBGL && !UNITY_EDITOR
            var renderEvent = UnityEngine.Rendering.CameraEvent.BeforeForwardOpaque;
            if (enabled) backdrop.AddCommandBuffer(renderEvent, fieldDraw);
            else backdrop.RemoveCommandBuffer(renderEvent, fieldDraw);
#endif
        }

#if UNITY_WEBGL && !UNITY_EDITOR
        public void RenderArenaTo(RenderTexture target)
        {
            backdrop.targetTexture = target;
            camera.targetTexture = target;
            try
            {
                backdrop.Render();
                camera.Render();
            }
            finally
            {
                camera.targetTexture = null;
                backdrop.targetTexture = null;
            }
        }
#endif

        public void SetHomeViewport(Rect rect, float aspect)
        {
            camera.rect = rect;
            camera.aspect = aspect;
        }

        public void OrbitHome(float degrees) => orbitPending += layout.ToUnityYaw(degrees);

        public void MoveArenaBackdrop(float elapsed, float cameraX, float day, float angle, float fogStart, float fogEnd)
        {
            field.SetVector("_Motion", new Vector4(elapsed, cameraX, day, 0));
            RenderSettings.fogStartDistance = fogStart;
            RenderSettings.fogEndDistance = fogEnd;
            light.color = Color.Lerp(new Color32(173, 196, 255, 255), new Color32(255, 225, 176, 255), day);
            light.intensity = Mathf.Lerp(0.44f, 1.43f, day);
            light.shadowStrength = Mathf.Lerp(0.34f, 0.76f, day);
            light.transform.rotation = Quaternion.LookRotation(new Vector3(Mathf.Sin(angle) * 13,
                -5.5f - Mathf.Abs(Mathf.Cos(angle)) * 8, -Mathf.Lerp(3.2f, 6.5f, day)));
        }

        public void BeginDeparture()
        {
            departureYaw = turntable.localEulerAngles.y;
            var animation = avatar.GetComponentInChildren<Animation>(true);
            animation["Running@loop"].wrapMode = WrapMode.Loop;
            animation["Running@loop"].speed = 1.2f;
            animation.CrossFade("Running@loop", 0.18f);
        }

        public void PlayDeparture(float progress)
        {
            turntable.localRotation = Quaternion.Euler(0, Mathf.LerpAngle(departureYaw, 180, Mathf.SmoothStep(0, 1, progress)), 0);
            turntable.localPosition = new Vector3(0, 0, -1.45f * progress * progress);
        }

        public void CaptureRunnerEntrance()
        {
            departureCenter = camera.WorldToScreenPoint(turntable.TransformPoint(Vector3.up * (layout.avatarSize * 0.5f)));
            departureHeight = Vector2.Distance(camera.WorldToScreenPoint(turntable.TransformPoint(Vector3.up * layout.avatarSize)),
                camera.WorldToScreenPoint(turntable.position));
            departureRotation = Quaternion.Inverse(camera.transform.rotation) * turntable.rotation;
        }

        public void BlendRunnerEntrance(float seconds)
        {
            const float duration = 0.88f;
            if (departureHeight <= 0) return;
            if (seconds >= duration)
            {
                departureHeight = 0;
                return;
            }
            float remaining = 1 - seconds / duration;
            float blend = remaining * remaining;
            var middle = Vector3.up * (layout.avatarSize * 0.5f);
            var target = camera.WorldToScreenPoint(runner.TransformPoint(middle));
            float height = Vector2.Distance(camera.WorldToScreenPoint(runner.TransformPoint(Vector3.up * layout.avatarSize)),
                camera.WorldToScreenPoint(runner.position));
            float ratio = Mathf.Lerp(1, Mathf.Min(3, departureHeight / Mathf.Max(1, height)), blend);
            target.x = Mathf.Lerp(target.x, departureCenter.x, blend);
            target.y = Mathf.Lerp(target.y, departureCenter.y, blend);
            runner.rotation = Quaternion.Slerp(runner.rotation, camera.transform.rotation * departureRotation, blend);
            runner.localScale *= ratio;
            runner.position += camera.ScreenToWorldPoint(target) - runner.TransformPoint(middle);
        }

        public void BeginRunner()
        {
            hasFallenBounds = false;
            homeShadowDistance = QualitySettings.shadowDistance;
            homeShadowResolution = QualitySettings.shadowResolution;
            homeFog = RenderSettings.fog;
            homeFogMode = RenderSettings.fogMode;
            homeFogColor = RenderSettings.fogColor;
            homeFogStart = RenderSettings.fogStartDistance;
            homeFogEnd = RenderSettings.fogEndDistance;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = new Color32(9, 10, 13, 255);
            RenderSettings.fog = true;
            QualitySettings.shadowDistance = 68;
            QualitySettings.shadowResolution = ShadowResolution.Medium;
            light.shadows = LightShadows.Soft;
            light.shadowStrength = 0.72f;
            sweat ??= new RunnerSweat(runner);
            holder.SetParent(runner, false);
            turntable.localPosition = Vector3.zero;
            runnerVisible = true;
            runnerRenderers = holder.GetComponentsInChildren<Renderer>(true);
        }

        public void PoseRunner(float x, float z, Quaternion floor, float roll, float lift, float slide, bool active, float pace, bool visible, float fall, float stumble)
        {
            if (runnerVisible != visible)
            {
                runnerVisible = visible;
                foreach (var part in runnerRenderers) part.forceRenderingOff = !visible;
            }
            runner.localPosition = new Vector3(-x - fall * 0.18f, lift + stumble * 0.12f, z - fall * 0.42f);
            runner.localScale = new Vector3(1, 1 - Mathf.Max(slide * 0.56f, stumble * 0.17f), 1);
            runner.localRotation = floor * Quaternion.Euler(slide * 19.48f - fall * 79.64f + stumble * 9.17f, 180, (-roll - fall * 0.24f) * Mathf.Rad2Deg);
            var animation = avatar.GetComponentInChildren<Animation>(true);
            var clip = animation["Running@loop"];
            clip.wrapMode = WrapMode.Loop;
            clip.speed = pace * (1 - slide * 0.75f) * (1 - fall);
            if (moving == active || (!active && fall > 0)) return;
            moving = active;
            animation.CrossFade(active ? "Running@loop" : Standing, 0.16f);
        }

        public void EndRunner()
        {
            var animation = avatar.GetComponentInChildren<Animation>(true);
            animation.Play(Standing);
            moving = false;
            light.shadows = LightShadows.None;
            light.color = Color.white;
            light.intensity = 1;
            light.transform.rotation = Quaternion.LookRotation(new Vector3(0.34f, -0.62f, -0.83f));
            QualitySettings.shadowDistance = homeShadowDistance;
            QualitySettings.shadowResolution = homeShadowResolution;
            RenderSettings.fog = homeFog;
            RenderSettings.fogMode = homeFogMode;
            RenderSettings.fogColor = homeFogColor;
            RenderSettings.fogStartDistance = homeFogStart;
            RenderSettings.fogEndDistance = homeFogEnd;
            foreach (var part in runnerRenderers) part.forceRenderingOff = false;
            holder.SetParent(turntable, false);
            sweat.Draw(0, false);
        }

        public void SupportRunnerOnFloor(Vector3 point, Quaternion floor, bool fallen)
        {
            if (!fallen)
            {
                hasFallenBounds = false;
                return;
            }
            var animation = avatar.GetComponentInChildren<Animation>(true);
            animation["Running@loop"].speed = 0;
            var normal = floor * Vector3.up;
            float clearance = 0.025f;
            if (!hasFallenBounds)
            {
                var world = runnerRenderers[0].bounds;
                foreach (var part in runnerRenderers) world.Encapsulate(part.bounds);
                fallenBounds = new Bounds(runner.InverseTransformPoint(world.center), Vector3.zero);
                for (int index = 0; index < 8; index++)
                {
                    var corner = world.center + Vector3.Scale(world.extents, CornerSigns(index));
                    fallenBounds.Encapsulate(runner.InverseTransformPoint(corner));
                }
                hasFallenBounds = true;
            }
            for (int index = 0; index < 8; index++)
            {
                var corner = fallenBounds.center + Vector3.Scale(fallenBounds.extents, CornerSigns(index));
                clearance = Mathf.Min(clearance, Vector3.Dot(runner.TransformPoint(corner) - point, normal));
            }
            runner.position += Vector3.up * ((0.025f - clearance) / normal.y);
        }

        private static Vector3 CornerSigns(int index) => new Vector3(
            (index & 1) == 0 ? -1 : 1, (index & 2) == 0 ? -1 : 1, (index & 4) == 0 ? -1 : 1);

        public float DrawRefugeSweat(float elapsed, bool active) => sweat.Draw(elapsed, active);

        public void Dispose()
        {
            sweat?.Dispose();
            fieldDraw.Release();
            Object.Destroy(field);
        }

        public void Show(GameObject model)
        {
            var next = model.GetComponentInChildren<Animation>(true);
            if (next == null || next[Standing] == null)
            {
                Object.Destroy(model);
                throw new System.InvalidOperationException("The GLB has no playable animation.");
            }

            if (avatar != null) Object.Destroy(avatar);
            avatar = model;
            hair = new HairContact(model.transform);
            holder.localPosition = Vector3.zero;
            holder.localScale = Vector3.one;
            model.transform.SetParent(holder, false);
            model.SetActive(true);
            var renderers = model.GetComponentsInChildren<Renderer>(true);
            var yaw = turntable.localRotation;
            turntable.localRotation = Quaternion.identity;
            if (renderers.Length > 0)
            {
                var bounds = renderers[0].bounds;
                foreach (var part in renderers) bounds.Encapsulate(part.bounds);
                var dimension = Mathf.Max(bounds.size.x, bounds.size.y, bounds.size.z);
                if (dimension > 0)
                {
                    var scale = layout.avatarSize / dimension;
                    holder.localScale = Vector3.one * scale;
                    holder.localPosition = -scale * new Vector3(bounds.center.x, bounds.min.y, bounds.center.z);
                }
            }

            turntable.localRotation = yaw;
            var active = next[Standing];
            active.wrapMode = WrapMode.Loop;
            active.speed = 1f;
            next.Play(Standing);
            active.time = 0f;
            next.Sample();
        }

        public void Fit()
        {
            float fov = camera.aspect < 1f ? layout.portraitFov : layout.landscapeFov;
            if (camera.fieldOfView != fov) camera.fieldOfView = fov;
            if (Mathf.Abs(orbitPending) > 0.001f)
            {
                float step = orbitPending * layout.orbitDamping;
                orbitPending -= step;
                camera.transform.RotateAround(homeLook, Vector3.up, step);
            }
            if (avatar != null)
            {
                float delta = Mathf.Min(layout.maxFrameSeconds, Time.unscaledDeltaTime);
                turntable.Rotate(0, layout.ToUnityYaw(delta * layout.idleYawRadiansPerSecond * Mathf.Rad2Deg), 0);
            }
        }

        public void SolveHairContact() => hair?.Solve();

    }
}
