using System;
using System.Collections.Generic;
using UnityEngine;

namespace FroCache
{
    internal sealed class HairContact
    {
        private sealed class Contact
        {
            public Transform Part, End;
            public Quaternion Original, Solved;
        }

        private readonly List<Contact> strands = new List<Contact>();
        private readonly List<Contact> arms = new List<Contact>(2);
        private readonly Transform root;
        private bool posed;

        public HairContact(Transform root)
        {
            this.root = root;
            var parts = root.GetComponentsInChildren<Transform>(true);
            foreach (var part in parts)
            {
                if (!IsHair(part)) continue;
                if (part.GetComponent<Renderer>() != null) continue;
                var tip = part.childCount > 0 && IsHair(part.GetChild(0)) ? part.GetChild(0) : null;
                if (tip == null && part.parent != null && IsHair(part.parent)) continue;
                strands.Add(new Contact { Part = part, End = tip });
            }
            foreach (var side in new[] { "Left", "Right" })
            {
                Transform shoulder = null, palm = null;
                foreach (var part in parts)
                {
                    if (part.name == "Character1_" + side + "Arm") shoulder = part;
                    else if (part.name == "Character1_" + side + "HandMiddle1") palm = part;
                }
                if (shoulder != null && palm != null) arms.Add(new Contact { Part = shoulder, End = palm });
            }
        }

        private static bool IsHair(Transform part) => part.name.IndexOf("hair", StringComparison.OrdinalIgnoreCase) >= 0;

        public void Restore()
        {
            if (!posed) return;
            foreach (var strand in strands) Restore(strand);
            foreach (var arm in arms) Restore(arm);
            posed = false;
        }

        private static void Restore(Contact contact)
        {
            if (contact.Part.localRotation == contact.Solved)
                contact.Part.localRotation = contact.Original;
        }

        private static void Turn(Transform part, Vector3 point, Vector3 displacement, float limit)
        {
            var from = part.parent.InverseTransformPoint(point) - part.localPosition;
            var to = part.parent.InverseTransformPoint(point + displacement) - part.localPosition;
            var bend = Quaternion.FromToRotation(from, to);
            part.localRotation = Quaternion.RotateTowards(Quaternion.identity, bend, limit) * part.localRotation;
        }

        public void Solve()
        {
            Restore();
            posed = true;
            var center = root.position;
            var across = root.right;
            var up = root.up;
            foreach (var strand in strands) strand.Original = strand.Part.localRotation;
            foreach (var arm in arms)
            {
                arm.Original = arm.Part.localRotation;
                var palm = arm.End.position;
                float side = Mathf.Sign(Vector3.Dot(palm - center, across));
                float deepest = 0;
                foreach (var strand in strands)
                {
                    var start = strand.Part.position;
                    var offset = palm - start;
                    if (strand.End != null)
                    {
                        var segment = strand.End.position - start;
                        if (segment.sqrMagnitude > 1e-8f)
                            offset -= segment * Mathf.Clamp01(Vector3.Dot(offset, segment) / segment.sqrMagnitude);
                    }
                    float distance = offset.magnitude;
                    float depth = 0.38f - distance;
                    if (depth <= 0 || distance < 1e-5f) continue;
                    offset *= depth / distance;
                    deepest = Mathf.Max(deepest, depth);
                    if (strand.End != null) Turn(strand.Part, strand.End.position, offset * -0.42f, 18.33f);
                }
                if (deepest > 0) Turn(arm.Part, palm, (across * (2.1f * side) - up * 0.75f) * deepest, 16.62f);
                arm.Solved = arm.Part.localRotation;
            }
            foreach (var strand in strands) strand.Solved = strand.Part.localRotation;
        }
    }
}
