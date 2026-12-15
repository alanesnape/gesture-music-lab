// One persistent volume per gateway. Count attempted model requests, not just
// successes. This limits calls even when billing data or the response is lost.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root=realpathSync(fileURLToPath(new URL("..",import.meta.url)));

export function openBudget(file,limits) {
  if (!isAbsolute(file)) throw Error("Use an absolute path to a private volume.");
  const path=existsSync(file) ? realpathSync(file) : join(realpathSync(dirname(file)),basename(file));
  const local=relative(root,path);
  if (!local.startsWith(".."+sep)) throw Error("Store usage counters outside the website.");
  const db=new DatabaseSync(path);
  try {
    chmodSync(path,0o600);
    db.exec(`PRAGMA busy_timeout=1000;
      CREATE TABLE IF NOT EXISTS counters (
        scope TEXT NOT NULL, account TEXT NOT NULL, bucket INTEGER NOT NULL, n INTEGER NOT NULL,
        PRIMARY KEY(scope, account, bucket)
      ) WITHOUT ROWID;`);
    const increment=db.prepare(`INSERT INTO counters(scope,account,bucket,n) VALUES(?,?,?,1)
      ON CONFLICT(scope,account,bucket) DO UPDATE SET n=n+1 WHERE n<?`);
    const sweep=db.prepare("DELETE FROM counters WHERE bucket < ?");
    return {
      charge(id,now=Date.now()) {
        const account=createHash("sha256").update(id).digest("hex");
        const minute=Math.floor(now/60000)*60, day=Math.floor(now/86400000)*86400;
        const windows=[
          ["minute",account,minute,limits.perMinute],
          ["day",account,day,limits.perDay],
          ["global","*",day,limits.totalDay]
        ];
        db.exec("BEGIN IMMEDIATE");
        try {
          sweep.run(day);
          for (const [scope,key,start,cap] of windows) {
            if (!increment.run(scope,key,start,cap).changes) {
              db.exec("ROLLBACK");
              return Math.max(1,start+(scope==="minute"?60:86400)-Math.floor(now/1000));
            }
          }
          db.exec("COMMIT");
          return 0;
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
      },
      close:()=>db.close()
    };
  } catch (err) {
    db.close();
    throw err;
  }
}
