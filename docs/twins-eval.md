# Path Twins leave-one-out evaluation

Date: 2026-11-28 (seeded demo data, `seed_demo` seed=42, 120 people)

```
semester=6 n=105 hit_rate=0.667 baseline=0.248
```

hit_rate is how often the most common outcome among a graduate's Path Twins (excluding themselves) matched that graduate's real latest outcome, while baseline is how often always guessing the most common outcome of everyone else would have. The role-to-elective/company correlation is built into the synthetic seed, so this number shows the harness works, not real-world accuracy.

The harness predicts from the top-k of all candidates (any visibility) internally; users see only public cards and a min-celled distribution.
