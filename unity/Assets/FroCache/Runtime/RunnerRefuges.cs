using System;
using System.Collections.Generic;
using UnityEngine;
using Object = UnityEngine.Object;

namespace FroCache
{
    internal sealed class RunnerRefuges : IDisposable
    {
        private const float RearLimit = 22;
        private static readonly Color32 Asphalt = new Color32(78, 73, 65, 255);
        private static readonly Color32 Fractured = new Color32(58, 52, 46, 255);
        private static readonly Color32 Paint = new Color32(231, 175, 82, 255);
        private static readonly Color32 Seam = new Color32(32, 29, 24, 255);
        private static readonly Color32 Fissure = new Color32(25, 17, 12, 255);
        private static readonly Color32 FractureEdge = new Color32(187, 121, 60, 255);
        private readonly RunnerGame game;
        private readonly float cycle;
        private readonly Material material, debrisPaint;
        private readonly List<(Mesh Mesh, Transform Transform, Mesh CrackMesh, GameObject Cracks, float At, int Lane, int Id, Vector2 Hinge, Bounds Bounds)> pieces = new List<(Mesh, Transform, Mesh, GameObject, float, int, int, Vector2, Bounds)>();
        private readonly Transform[] debris = new Transform[14];
        private readonly Mesh fragment;

        public RunnerRefuges(RunnerGame game, Transform parent, List<float> roadSamples)
        {
            this.game = game;
            cycle = game.Travel(game.duration);
            material = new Material(Shader.Find("Sprites/Default"));
            debrisPaint = new Material(material);
            var adjoining = new List<float>(roadSamples.Count * 3);
            for (int i = 0; i < roadSamples.Count - 1; i++) adjoining.Add(roadSamples[i] - cycle);
            adjoining.AddRange(roadSamples);
            for (int i = 1; i < roadSamples.Count; i++) adjoining.Add(roadSamples[i] + cycle);
            int Nearest(float distance)
            {
                int i = 1;
                while (i < adjoining.Count - 1 && (adjoining[i] + adjoining[i + 1]) / 2 < distance) i++;
                return i;
            }
            for (int index = 0; index < game.rows.Length; index++)
            {
                float at = game.rows[index].at;
                if (game.InSpace(at)) continue;
                float before = index == 0 ? game.rows[game.rows.Length - 1].at - game.duration : game.rows[index - 1].at;
                float after = index == game.rows.Length - 1 ? game.rows[0].at + game.duration : game.rows[index + 1].at;
                float start = game.Travel(game.InSpace(before) ? game.spaceEnd : (at + before) / 2);
                float end = game.Travel(game.InSpace(after) ? game.spaceStart : (at + after) / 2);
                int first = Nearest(start);
                var samples = adjoining.GetRange(first, Nearest(end) - first + 1);
                foreach (int lane in new[] { -1, 3 })
                {
                    var mesh = Build(game.Travel(at), samples, lane);
                    var panel = new GameObject("Emergency shoulder");
                    panel.transform.SetParent(parent, false);
                    panel.AddComponent<MeshFilter>().sharedMesh = mesh;
                    panel.AddComponent<MeshRenderer>().sharedMaterial = material;
                    var cracks = new GameObject("Cracks");
                    cracks.transform.SetParent(panel.transform, false);
                    var crackMesh = Build(game.Travel(at), samples, lane, true);
                    cracks.AddComponent<MeshFilter>().sharedMesh = crackMesh;
                    cracks.AddComponent<MeshRenderer>().sharedMaterial = material;
                    cracks.SetActive(false);
                    float side = Mathf.Sign(game.LanePosition(lane));
                    var pivot = game.Path(game.Travel(at), side * (1 + RunnerCourse.LaneHalfWidth));
                    pieces.Add((mesh, panel.transform, crackMesh, cracks, game.Travel(at), lane,
                        game.RefugePanel(index, lane), new Vector2(-pivot.x, pivot.y), mesh.bounds));
                }
            }
            var prototype = GameObject.CreatePrimitive(PrimitiveType.Cube);
            fragment = prototype.GetComponent<MeshFilter>().sharedMesh;
            Object.Destroy(prototype);
            for (int index = 0; index < debris.Length; index++)
            {
                var piece = new GameObject("Shoulder debris");
                piece.transform.SetParent(parent, false);
                piece.transform.localScale = new Vector3(0.14f, 0.06f, 0.19f);
                piece.AddComponent<MeshFilter>().sharedMesh = fragment;
                piece.AddComponent<MeshRenderer>().sharedMaterial = debrisPaint;
                piece.SetActive(false);
                debris[index] = piece.transform;
            }
        }

        private Mesh Build(float distance, List<float> samples, int lane, bool crack = false)
        {
            var vertices = new List<Vector3>();
            var colors = new List<Color32>();
            float center = game.LanePosition(lane);
            float side = Mathf.Sign(center);
            float half = game.refugeHalfWidth;
            float inner = 1 + RunnerCourse.LaneHalfWidth - game.refugeOffset;

            void Vertex(float at, float offset, Color32 tint, float height)
            {
                var point = game.Path(at, center + side * offset);
                vertices.Add(new Vector3(-point.x, point.y + height, point.z + distance - at));
                colors.Add(tint);
            }
            void Strip(float a, float b, float left, float right, Color32 tint, float height = 0, float across = 0)
            {
                Vertex(a, left, tint, height); Vertex(b, left + across, tint, height); Vertex(a, right, tint, height);
                Vertex(a, right, tint, height); Vertex(b, left + across, tint, height); Vertex(b, right + across, tint, height);
            }
            if (crack)
            {
                float span = half - inner;
                foreach (var stroke in game.refugeCracks)
                {
                    float left = inner + (stroke.from - stroke.width) * span;
                    float right = inner + (stroke.from + stroke.width) * span;
                    float across = (stroke.to - stroke.from) * span;
                    Strip(distance + stroke.a, distance + stroke.b, left, right, FractureEdge, 0.026f, across);
                    Strip(distance + stroke.a, distance + stroke.b, left, right - stroke.width * span * 0.6f, Fissure, 0.032f, across);
                }
            }
            else for (int index = 0; index < samples.Count - 1; index++)
            {
                float a = samples[index], b = samples[index + 1];
                Strip(a, b, inner, half, index % 3 == 1 ? Fractured : Asphalt);
                Strip(a, b, half - 0.025f, half, Fractured, 0.025f);
                if (index % 3 != 1) Strip(a, b, inner + 0.025f, inner + 0.068f, Paint, 0.022f);
                if (index % 4 == 2) Strip(a + (b - a) * 0.6f, b, inner, half * 0.26f, Seam, 0.018f);
            }
            var mesh = new Mesh();
            mesh.SetVertices(vertices);
            mesh.SetColors(colors);
            mesh.SetIndices(System.Linq.Enumerable.ToArray(System.Linq.Enumerable.Range(0, vertices.Count)), MeshTopology.Triangles, 0);
            return mesh;
        }

        public void Draw(RunnerGame.Run run, int selectedLane, float distance, float day, float sight)
        {
            material.color = Color.Lerp(new Color(0.43f, 0.42f, 0.47f), Color.white, day);
            float age = run.elapsed - run.fellAt;
            int warningPanel = game.RefugeWarning(run, selectedLane);
            int brokenPanel = game.RefugePanel(run.fellGate, run.fellLane);
            foreach (var (_, panel, _, cracks, at, lane, id, hinge, bounds) in pieces)
            {
                float z = distance - at;
                if (z > cycle / 2) z -= cycle;
                else if (z < -cycle / 2) z += cycle;
                bool broken = age < game.fallDuration + RearLimit / game.speed && id == brokenPanel;
                bool visible = z + bounds.min.z <= RearLimit && z + bounds.max.z >= -sight;
                panel.gameObject.SetActive(visible);
                if (!visible) continue;
                bool warning = id == warningPanel;
                cracks.SetActive(warning || broken);
                float shake = warning ? Mathf.Sin(run.elapsed * 47 + at) * 0.033f : 0;
                cracks.transform.localPosition = new Vector3(0, shake * 0.35f, 0);
                float t = broken ? Mathf.Clamp01(age / game.fallDuration) : 0;
                float side = Mathf.Sign(game.LanePosition(lane));
                var roll = Quaternion.Euler(0, 0, side * (2.1f * t - 0.6f * t * t) * Mathf.Rad2Deg);
                Vector3 pivot = hinge;
                panel.SetLocalPositionAndRotation(
                    pivot - roll * pivot + new Vector3(-side * 1.5f * t * t, -12 * t * t, z), roll);
            }
            bool falling = age < game.fallDuration;
            if (falling) debrisPaint.color = Color.Lerp(new Color32(80, 62, 56, 255), new Color32(132, 109, 84, 255), day);
            float originOffset = 0;
            Vector3 origin = Vector3.zero;
            if (falling)
            {
                float at = game.Travel(game.rows[run.fellGate % game.rows.Length].at);
                origin = game.Path(at, game.LanePosition(run.fellLane));
                originOffset = distance - at;
                originOffset -= Mathf.Round(originOffset / cycle) * cycle;
            }
            for (int index = 0; index < debris.Length; index++)
            {
                debris[index].gameObject.SetActive(falling);
                if (!falling) continue;
                float angle = index * 2.4f;
                debris[index].localRotation = Quaternion.Euler((angle + age * (6 + index)) * Mathf.Rad2Deg, angle, 0);
                debris[index].localPosition = new Vector3(-origin.x - Mathf.Sign(game.LanePosition(run.fellLane)) * age * (1.6f + Mathf.Cos(angle) * 1.4f),
                    origin.y + 0.45f + (2.3f + index % 4) * age - 12 * age * age,
                    origin.z + originOffset + Mathf.Sin(angle) * (0.38f + 2 * age));
            }
        }

        public void Dispose()
        {
            foreach (var (mesh, _, crack, _, _, _, _, _, _) in pieces) { Object.Destroy(mesh); Object.Destroy(crack); }
            Object.Destroy(material);
            Object.Destroy(debrisPaint);
        }
    }
}
