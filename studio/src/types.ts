export interface PaletteSwatch {
  hex: string;
  ratio: number;
  role: 'background' | 'surface' | 'ink' | 'accent' | 'secondary';
}

export interface DesignDNA {
  summary?: string;
  aesthetic_archetype?: string;
  color_system?: Record<string, string | undefined>;
  typography?: {
    heading_style?: string;
    body_style?: string;
    scale_contrast?: string;
    tracking_rules?: string;
    case_rules?: string;
    suggested_fonts?: string[];
    notes?: string;
  };
  layout_and_grid?: Record<string, string | undefined>;
  surfaces_and_radii?: Record<string, string | undefined>;
  motion_language?: {
    pace?: string;
    style?: string;
    allowed_moves?: string[];
    forbidden_moves?: string[];
  };
  signature_moves?: string[];
  anti_patterns?: string[];
  best_used_for?: string[];
}

export interface Slice {
  id: string;
  screen_id: string;
  project_id: string;
  slice_index: number;
  file_path: string;
  width: number;
  height: number;
  y_start: number;
  y_end: number;
  section_type: string;
  components: string[];
  caption: string;
}

export interface Screen {
  id: string;
  project_id: string;
  title: string;
  page_type: string;
  viewport: string;
  original_filename: string;
  file_path: string;
  thumb_path: string;
  width: number;
  height: number;
  palette: PaletteSwatch[];
  polarity: string;
  notes: string;
  sort_order: number;
  slices?: Slice[];
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  description: string;
  niche: string;
  style_tags: string[];
  mood: string;
  polarity: 'light' | 'dark' | 'mixed';
  is_gold_standard: boolean;
  designer_notes: string;
  extracted_palette: PaletteSwatch[];
  dna_status: 'pending' | 'indexed';
  design_dna: DesignDNA;
  created_at: string;
  updated_at: string;
  screen_count?: number;
  slice_count?: number;
  cover_thumb?: string | null;
}

export interface VaultStats {
  total_projects: number;
  indexed_projects: number;
  pending_projects: number;
  gold_projects: number;
  total_screens: number;
  total_slices: number;
}

export interface ConnectConfig {
  baseUrl: string;
  mcpUrl: string;
  token: string;
  clients: {
    antigravity: {
      title: string;
      mcpConfigPath: string;
      mcpConfigJson: string;
      skillPath: string;
      installPs1: string;
      installSh: string;
    };
    claude: {
      title: string;
      mcpCommand: string;
      skillPath: string;
      installSh: string;
    };
    codex: {
      title: string;
      mcpCommand: string;
      configToml: string;
      skillPath: string;
      installSh: string;
    };
  };
}
