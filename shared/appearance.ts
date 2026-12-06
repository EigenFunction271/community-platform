export const appearanceIds = [
  "highlands",
  "volcanic-coast",
  "rainforest",
  "studio",
  "after-hours",
  "field-notes",
] as const;
export type AppearanceId = (typeof appearanceIds)[number];
export const appearances: Record<
  AppearanceId,
  { title: string; description: string; image: string; accent: string }
> = {
  highlands: {
    title: "Highlands",
    description: "Misty peaks and a bright horizon.",
    image: "/images/highlands.webp",
    accent: "#17614a",
  },
  "volcanic-coast": {
    title: "Volcanic coast",
    description: "Dark cliffs, open water, and sunset.",
    image: "/images/volcanic-coast.webp",
    accent: "#9a482d",
  },
  rainforest: {
    title: "Rainforest",
    description: "Deep green, morning light, and room to grow.",
    image: "/images/rainforest.webp",
    accent: "#17614a",
  },
  studio: {
    title: "Studio",
    description: "Light, open, and made for building together.",
    image: "/images/studio.webp",
    accent: "#17614a",
  },
  "after-hours": {
    title: "After hours",
    description: "Deep blue and bright ideas for creative collectives.",
    image: "/images/after-hours.webp",
    accent: "#5450be",
  },
  "field-notes": {
    title: "Field notes",
    description: "Warm paper and earthy colour for a local gathering.",
    image: "/images/field-notes.webp",
    accent: "#9a482d",
  },
};
