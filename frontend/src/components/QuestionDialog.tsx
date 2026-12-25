import { useLayoutEffect, useRef } from "react";
import { Dialog, type DialogProps } from "@mui/material";

// INPUT: the props of a dialog that asks the user to choose
// OUTPUT: that dialog
// EFFECT: Ignores pointer clicks for half a second after opening, so the second click of a double click cannot answer or dismiss the question
export function QuestionDialog(props: DialogProps) {
  const openedAt = useRef(0);
  useLayoutEffect(() => { if (props.open) openedAt.current = performance.now(); }, [props.open]);
  return <Dialog {...props} onClickCapture={event => {
    if (event.detail > 0 && performance.now() - openedAt.current < 500) {
      event.preventDefault();
      event.stopPropagation();
    }
  }}/>;
}
