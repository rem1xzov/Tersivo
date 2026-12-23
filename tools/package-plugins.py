"""Pack the inspectable Tersivo project marketplace for both desktop clients."""
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
# This is a package, not a copy of the user's CWD. Never include a profile or build tree.
FILES = (
    "LICENSE",
    ".agents/plugins/marketplace.json",
    ".claude-plugin/marketplace.json",
    "plugins/tersivo/.codex-plugin/plugin.json",
    "plugins/tersivo/.claude-plugin/plugin.json",
    "plugins/tersivo/codex-mcp.json",
    "plugins/tersivo/server/bridge.cjs",
    "plugins/tersivo/skills/build-game/SKILL.md",
    "plugins/tersivo/skills/build-game/references/project-format.md",
    "plugins/tersivo/skills/build-game/references/live-project.md",
    "plugins/tersivo/skills/build-game/references/rail-runner.tersivo",
    "plugins/tersivo/skills/build-game/references/keygate.tersivo",
    "plugins/tersivo/skills/build-game/scripts/new-game.cjs",
    "plugins/tersivo/assets/icon.png",
    "plugins/tersivo/LICENSE",
    "plugins/tersivo/README.md",
)
def pack(target: Path):
    target.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(target,'w') as archive:
        for name in sorted(FILES):
            src=ROOT/name
            if src.resolve()!=src or not src.is_file(): raise ValueError(f"Missing regular package file: {name}")
            info=zipfile.ZipInfo(name,(1980,1,1,0,0,0));info.create_system=3
            info.external_attr=0o100644 << 16;info.compress_type=zipfile.ZIP_DEFLATED
            archive.writestr(info, src.read_bytes())
        readme=zipfile.ZipInfo("README.md",(1980,1,1,0,0,0));readme.create_system=3;readme.external_attr=0o100644<<16
        archive.writestr(readme, (ROOT/"plugins/tersivo/README.md").read_bytes())
if __name__=="__main__":
    if len(sys.argv)!=2: raise SystemExit("Usage: python tools/package-plugins.py OUTPUT.zip")
    pack(Path(sys.argv[1]))
