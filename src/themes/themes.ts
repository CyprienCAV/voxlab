export type ThemeId =
  | 'obsidian-gold'
  | 'voxlab-cyber'
  | 'obsidian-amber'
  | 'midnight-neon'
  | 'minimal-dark';

export const DEFAULT_THEME_ID: ThemeId = 'obsidian-gold';

export interface ThemeDefinition {
  id: ThemeId;
  nameKey: string;
  descKey: string;
  swatches: {
    bg: string;
    panel: string;
    accent: string;
    secondary: string;
  };
}

export const THEMES: ThemeDefinition[] = [
  {
    id: 'obsidian-gold',
    nameKey: 'settings.appearance.themes.obsidianGold.name',
    descKey: 'settings.appearance.themes.obsidianGold.desc',
    swatches: {
      bg: '#0b0d12',
      panel: '#11141b',
      accent: '#d8b88c',
      secondary: '#f4e4cb',
    },
  },
  {
    id: 'voxlab-cyber',
    nameKey: 'settings.appearance.themes.voxlabCyber.name',
    descKey: 'settings.appearance.themes.voxlabCyber.desc',
    swatches: {
      bg: '#0b0e17',
      panel: '#121726',
      accent: '#8b5cf6',
      secondary: '#c4b5fd',
    },
  },
  {
    id: 'obsidian-amber',
    nameKey: 'settings.appearance.themes.obsidianAmber.name',
    descKey: 'settings.appearance.themes.obsidianAmber.desc',
    swatches: {
      bg: '#0a0a0c',
      panel: '#131317',
      accent: '#f59e0b',
      secondary: '#d97706',
    },
  },
  {
    id: 'midnight-neon',
    nameKey: 'settings.appearance.themes.midnightNeon.name',
    descKey: 'settings.appearance.themes.midnightNeon.desc',
    swatches: {
      bg: '#070b14',
      panel: '#0e1526',
      accent: '#06b6d4',
      secondary: '#ec4899',
    },
  },
  {
    id: 'minimal-dark',
    nameKey: 'settings.appearance.themes.minimalDark.name',
    descKey: 'settings.appearance.themes.minimalDark.desc',
    swatches: {
      bg: '#111214',
      panel: '#191b1f',
      accent: '#f4f4f5',
      secondary: '#a1a1aa',
    },
  },
];

export function isValidTheme(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}
