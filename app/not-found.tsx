import { NotFoundMessage } from "./_ui/load-result.tsx";
import { PageFrame } from "./_ui/page-frame.tsx";

export default function NotFoundPage() {
  return (
    <PageFrame title="Page not found">
      <NotFoundMessage />
    </PageFrame>
  );
}
