import { Suspense } from "react";

import { AcceptInvite } from "@/features/workspace";

export default function Page() {
  return (
    <Suspense>
      <AcceptInvite />
    </Suspense>
  );
}
