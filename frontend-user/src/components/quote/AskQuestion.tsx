"use client";

import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Notice,
  TextAreaField,
} from "@/components/ui";
import { quotePath } from "@/lib/quote";

export function AskQuestion({ token }: { token: string }) {
  const [state, setState] = useState<"closed" | "open" | "sent">("closed");
  return (
    <>
      {state === "sent" && (
        <Notice tone="success">
          Your question is with us. We will call or write you back.
        </Notice>
      )}
      <Button variant="secondary" block onClick={() => setState("open")}>
        Ask a question
      </Button>
      {state === "open" && (
        <Dialog title="Ask a question" onClose={() => setState("closed")}>
          <ApiForm
            method="POST"
            path={`${quotePath(token)}/question`}
            body={(form) => ({ text: form.text("text") })}
            submitLabel="Send"
            onSaved={() => setState("sent")}
            actions={
              <Button variant="secondary" onClick={() => setState("closed")}>
                Cancel
              </Button>
            }
          >
            {(errors) => (
              <TextAreaField
                label="Your question"
                name="text"
                rows={4}
                error={errors.text}
              />
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}
