# Reads startup events of a real `claude -p` and kills it before the model answers.
import json, subprocess, sys, time, threading
cwd=sys.argv[1]; extra=sys.argv[2:]
p=subprocess.Popen(["claude","-p","hi","--output-format","stream-json","--verbose","--include-hook-events","--no-session-persistence","--max-turns","1"]+extra,cwd=cwd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,stdin=subprocess.DEVNULL,text=True)
threading.Timer(40,p.kill).start()
for line in p.stdout:
    try:e=json.loads(line)
    except: continue
    t=e.get("type"); s=e.get("subtype")
    if t=="system" and s in("hook_started","hook_response"):
        if s=="hook_response":
            o=(e.get("output") or e.get("stdout") or "")
            print("hook",e.get("hook_event"),e.get("hook_name"),"| probe" if "PROBE" in o else "", o[:120] if "PROBE" in o else "", "| chars",len(o))
    if t=="system" and s=="init":
        print("plugins probe:",[x for x in e["plugins"] if "probe" in (x["name"] if isinstance(x,dict) else x)])
        print("skills probe:",[x for x in e["skills"] if any(k in x for k in("probe","hello","rt","sub")) and len(x)<20])
        p.kill();break
