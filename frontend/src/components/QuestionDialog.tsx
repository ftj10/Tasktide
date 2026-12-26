import { useLayoutEffect, useRef } from "react";
import { Dialog, type DialogProps } from "@mui/material";

// INPUT: the props of a dialog that asks the user to choose, and its current step if it has several
// OUTPUT: that dialog
// EFFECT: Ignores pointer clicks for half a second after opening or changing the step, so the second click of a double click cannot answer or dismiss the question
export function QuestionDialog({ step, ...props }: DialogProps & { step?: string }) {
  const openedAt = useRef(0);
  useLayoutEffect(() => { if (props.open) openedAt.current = performance.now(); }, [props.open, step]);
  return <Dialog {...props} onClickCapture={event => {
    if (event.detail > 0 && performance.now() - openedAt.current < 500) {
      event.preventDefault();
      event.stopPropagation();
    }
  }}/>;
}
