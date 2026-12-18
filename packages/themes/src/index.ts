export const accents = {
  Graphite: ["#262627", "#ececef"],
  Teal: ["#00685d", "#73e3cc"],
  Indigo: ["#5035bd", "#bcb0ff"],
} as const;
export type Accent = keyof typeof accents;
