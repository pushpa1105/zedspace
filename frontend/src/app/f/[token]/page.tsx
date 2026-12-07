import { Suspense } from "react";

import { PublicForm } from "@/features/forms";

/** A public form: no account needed, nothing of the workspace is shown. */
export default function Page() {
  return (
    <Suspense>
      <PublicForm />
    </Suspense>
  );
}
