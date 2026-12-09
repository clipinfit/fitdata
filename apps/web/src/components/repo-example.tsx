import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import { readRepoExample } from "@/lib/examples";

export function RepoExample({ path, title }: { path: string; title?: string }) {
  const code = readRepoExample(path);
  return (
    <div className="my-4">
      <DynamicCodeBlock
        lang="json"
        code={code}
        codeblock={{ title: title ?? path }}
      />
    </div>
  );
}
