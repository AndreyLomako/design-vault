export interface PaletteSwatch {
  hex: string;
  ratio: number;
  role: 'background' | 'surface' | 'ink' | 'accent' | 'secondary';
}

export interface DesignDNA {
  summary?: string;
  aesthetic_archetype?: string;
  color_system?: {
    background?: string;
    surface?: string;
    surface_alt?: string;
    ink_primary?: string;
    ink_secondary?: string;
    accent?: string;
    border?: string;
    usage_ratio?: string;
    notes?: string;
  };
  typography?: {
    heading_style?: string;
    body_style?: string;
    scale_contrast?: string;
    tracking_rules?: string;
    case_rules?: string;
    suggested_fonts?: string[];
    notes?: string;
  };
  layout_and_grid?: {
    max_width?: string;
    grid_structure?: string;
    density?: string;
    section_rhythm?: string;
    card_grammar?: string;
    whitespace_philosophy?: string;
  };
  surfaces_and_radii?: {
    border_radius?: string;
    border_style?: string;
    shadows?: string;
    glass_or_flat?: string;
    photo_treatment?: string;
  };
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

export interface ProjectRow {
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

export interface ScreenRow {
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
  created_at: string;
  slices?: SliceRow[];
}

export interface SliceRow {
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
  created_at: string;
}
