# Starts a real `claude -p`, reads only the first "init" event (sent before any
# model call), kills the process, so this costs no tokens.
import json, subprocess, sys, os
cwd = sys.argv[1]
p = subprocess.Popen(["claude","-p","hi","--output-format","stream-json","--verbose","--no-session-persistence","--max-turns","1"],
    cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, text=True)
try:
    for line in p.stdout:
        try: e = json.loads(line)
        except Exception: continue
        if e.get("type")=="system" and e.get("subtype")=="init":
            tools = e.get("tools",[]); mcp = e.get("mcp_servers",[])
            base = [t for t in tools if not t.startswith("mcp__")]
            print("model:", e.get("model"), "| permissionMode:", e.get("permissionMode"))
            print("non-mcp tools:", ", ".join(base))
            print("mcp servers:", ", ".join(f"{m['name']}={m['status']}" for m in mcp))
            print("mcp tools count:", len(tools)-len(base))
            print("skills count:", len(e.get("skills",[])), "| plugins:", len(e.get("plugins",[])))
            for k in ("SearchPlugins","SuggestSkills","SuggestPluginInstall","SearchSkills","ListSkills","ToolSearch","Skill","WebSearch","WebFetch"):
                print(" ", k, k in tools)
            print("  mcp-registry tools:", [t for t in tools if "registry" in t][:5])
            print("  github search:", [t for t in tools if "search_repositories" in t])
            break
finally:
    p.kill()
