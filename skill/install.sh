#!/usr/bin/env bash
set -euo pipefail

URL="http://localhost:4310"
TOKEN="dv_local_team_token_2026"
TARGET="all"
PROJECT_DIR="$(pwd)"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url) URL="$2"; shift 2 ;;
    --token) TOKEN="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --dir) PROJECT_DIR="$2"; shift 2 ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

BASE_URL="${URL%/}"

install_skill() {
  local dest="$1/design-vault"
  mkdir -p "$dest/references"
  curl -fsSL "$BASE_URL/api/connect/skill/SKILL.md" -o "$dest/SKILL.md"
  curl -fsSL "$BASE_URL/api/connect/skill/references/anti-ai-slop-checklist.md" -o "$dest/references/anti-ai-slop-checklist.md"
  curl -fsSL "$BASE_URL/api/connect/skill/references/dna-schema.md" -o "$dest/references/dna-schema.md"
  echo "  [OK] Installed skill to $dest"
}

echo "Installing Design Vault into $PROJECT_DIR (target=$TARGET)"

if [[ "$TARGET" == "antigravity" || "$TARGET" == "all" ]]; then
  PLUGIN_DIR="$PROJECT_DIR/.agents/plugins/design-vault"
  mkdir -p "$PLUGIN_DIR"
  cat > "$PLUGIN_DIR/plugin.json" <<EOF
{
  "name": "design-vault"
}
EOF
  cat > "$PLUGIN_DIR/mcp_config.json" <<EOF
{
  "mcpServers": {
    "design-vault": {
      "url": "$BASE_URL/mcp?token=$TOKEN",
      "headers": {
        "Authorization": "Bearer $TOKEN"
      }
    }
  }
}
EOF
  install_skill "$PLUGIN_DIR/skills"
  echo "  [OK] Installed Antigravity Plugin (MCP + Skill) to $PLUGIN_DIR"
fi

if [[ "$TARGET" == "codex" || "$TARGET" == "all" ]]; then
  install_skill "$PROJECT_DIR/.agents/skills"
fi

if [[ "$TARGET" == "claude" || "$TARGET" == "all" ]]; then
  install_skill "$PROJECT_DIR/.claude/skills"
fi

echo ""
echo "Done! Agent MCP setup:"
echo "  - Antigravity: Ready automatically via .agents/plugins/design-vault/!"
echo "  - Claude Code: claude mcp add --transport http design-vault \"$BASE_URL/mcp\" --header \"Authorization: Bearer $TOKEN\""
echo "  - Codex:       Add [mcp_servers.design-vault] url = \"$BASE_URL/mcp\" and http_headers = { Authorization = \"Bearer $TOKEN\" } to ~/.codex/config.toml"
