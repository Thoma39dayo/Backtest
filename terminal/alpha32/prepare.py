"""Derive a separate loader, keeping V3.1 and its quote cache read-only."""
from pathlib import Path
import hashlib
root=Path(__file__).resolve().parent
s=(root.parent/'alpha31/tape.mjs').read_text(encoding='utf-8')
if hashlib.sha256(s.encode()).hexdigest()!='4c82f933853052f9c276266dc948b64bf3f318b16fa99ebc394da58513cda833':
    raise SystemExit('Expected V3.1 commit 0746126')
s="import {linkRoster} from './rules.mjs';\n"+s.replace("roster = JSON.parse(read(new URL('../members27.json', import.meta.url)));","roster = linkRoster(JSON.parse(read(new URL('../members27.json', import.meta.url))));")
p=root/'linked.generated.mjs'
if not p.exists():p.write_text(s,encoding='utf-8')
elif p.read_text(encoding='utf-8')!=s:raise SystemExit('Unexpected loader contents')
