import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Demo } from "./Demo";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const file = (name: string) => screen.getByRole("group", { name });

describe("Learn Git", () => {
  it("pauses auto-play for a note, replays staging and inspects a saved version", () => {
    vi.useFakeTimers();
    render(<Demo open onClose={vi.fn()} />);
    click("Auto-play");
    for (let i = 0; i < 5; i++) act(() => vi.advanceTimersByTime(8000));
    expect(screen.getByRole("textbox")).toHaveValue("Plan a picnic");
    click("Replay step");
    expect(file("Staging area")).toHaveTextContent("Nothing staged");
    act(() => vi.advanceTimersByTime(1000));
    expect(file("Staging area")).toHaveTextContent("Saturday");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "My picnic" } });
    click("Commit the plan");
    click("Cookies");
    click(/My picnic/);
    expect(screen.getByText(/No parent/)).toBeInTheDocument();
    expect(file("Your folder")).toHaveTextContent("Cookies");
    expect(file("Last commit")).not.toHaveTextContent("Cookies");
    click("Back");
    click("Apples");
    expect(file("Your folder")).toHaveTextContent("Apples");
  });

  it("supports retries, chapter jumps, progress, free practice and restart", () => {
    render(<Demo open onClose={vi.fn()} />);
    click(/What gets saved/);
    click("Grapes");
    click("Stage the change");
    click("Change noon to 1 pm");
    click("Compare both edits");
    click("1 pm");
    expect(screen.getByRole("alert")).toHaveTextContent("Try again");
    click("Noon");
    expect(screen.getByRole("progressbar")).toHaveValue(5);
    click(/Practice on your own/);
    expect(file("Your folder")).toHaveTextContent("Grapes");
    const panel = within(screen.getByRole("region", { name: "Current lesson" }));
    expect(panel.getByRole("button", { name: /^Commit / })).toBeDisabled();
    click("Frisbee");
    click(/^Stage git/);
    click("Cherries");
    click(/^Commit git/);
    click(/^Push git/);
    expect(screen.getByText(/Sam can now pull Frisbee/)).toBeInTheDocument();
    click("Start over");
    expect(screen.getByRole("progressbar")).toHaveValue(0);
    expect(screen.getByText("No saves yet")).toBeInTheDocument();
  });
});
