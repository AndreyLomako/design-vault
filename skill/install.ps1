param(
  [ValidateSet("antigravity", "claude", "codex", "all")]
  [string]$Target = "all",
  [string]$Url = "http://localhost:4310",
  [string]$Token = "dv_local_team_token_2026",
  [string]$ProjectDir = (Get-Location).Path
)

$ErrorActionPreference = "Stop"
$BaseUrl = $Url.TrimEnd("/")

function Install-SkillTo([string]$DestRoot) {
  $SkillDir = Join-Path $DestRoot "design-vault"
  $RefDir = Join-Path $SkillDir "references"
  New-Item -ItemType Directory -Force -Path $RefDir | Out-Null

  $LocalSource = Join-Path $PSScriptRoot "design-vault"
  if ($PSScriptRoot -and (Test-Path (Join-Path $LocalSource "SKILL.md"))) {
    Copy-Item -Force (Join-Path $LocalSource "SKILL.md") (Join-Path $SkillDir "SKILL.md")
    Copy-Item -Force (Join-Path $LocalSource "references\*") $RefDir
  } else {
    Invoke-WebRequest -UseBasicParsing "$BaseUrl/api/connect/skill/SKILL.md" -OutFile (Join-Path $SkillDir "SKILL.md")
    Invoke-WebRequest -UseBasicParsing "$BaseUrl/api/connect/skill/references/anti-ai-slop-checklist.md" -OutFile (Join-Path $RefDir "anti-ai-slop-checklist.md")
    Invoke-WebRequest -UseBasicParsing "$BaseUrl/api/connect/skill/references/dna-schema.md" -OutFile (Join-Path $RefDir "dna-schema.md")
  }
  Write-Host "  [OK] Installed skill to $SkillDir" -ForegroundColor Green
}

Write-Host "Installing Design Vault into: $ProjectDir (Target=$Target)" -ForegroundColor Cyan

# Antigravity: Native Plugin bundle (.agents/plugins/design-vault/) containing plugin.json + mcp_config.json + skills/design-vault/
if ($Target -eq "antigravity" -or $Target -eq "all") {
  $PluginDir = Join-Path $ProjectDir ".agents\plugins\design-vault"
  New-Item -ItemType Directory -Force -Path $PluginDir | Out-Null
  Set-Content -Path (Join-Path $PluginDir "plugin.json") -Value "{`n  `"name`": `"design-vault`"`n}" -Encoding UTF8
  $McpJson = @"
{
  "mcpServers": {
    "design-vault": {
      "url": "$BaseUrl/mcp?token=$Token",
      "headers": {
        "Authorization": "Bearer $Token"
      }
    }
  }
}
"@
  Set-Content -Path (Join-Path $PluginDir "mcp_config.json") -Value $McpJson -Encoding UTF8
  Install-SkillTo (Join-Path $PluginDir "skills")
  Write-Host "  [OK] Installed Antigravity Plugin (MCP + Skill) to $PluginDir" -ForegroundColor Green
}

# Codex: .agents/skills/design-vault/
if ($Target -eq "codex" -or $Target -eq "all") {
  Install-SkillTo (Join-Path $ProjectDir ".agents\skills")
}

# Claude Code: .claude/skills/design-vault/
if ($Target -eq "claude" -or $Target -eq "all") {
  Install-SkillTo (Join-Path $ProjectDir ".claude\skills")
}

Write-Host ""
Write-Host "Done! Agent MCP setup:" -ForegroundColor Cyan
Write-Host "  - Antigravity: Ready automatically via .agents/plugins/design-vault/!"
Write-Host "  - Claude Code: claude mcp add --transport http design-vault `"$BaseUrl/mcp`" --header `"Authorization: Bearer $Token`""
Write-Host "  - Codex:       Add [mcp_servers.design-vault] url = `"$BaseUrl/mcp`" and http_headers = { Authorization = `"Bearer $Token`" } to ~/.codex/config.toml"
