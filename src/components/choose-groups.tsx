import { Link } from "@tanstack/react-router";

/** Shown instead of the channels while no channel groups are chosen. */
export function ChooseGroups() {
  return (
    <div className="p-16 portrait:p-6">
      <h1 className="mb-6 text-5xl font-black">Choose your channels</h1>
      <p className="mb-8 max-w-4xl text-3xl text-muted-foreground">Your playlist is ready. Pick the channel groups you want to see.</p>
      <Link to="/groups" data-nav data-autofocus className="tv-focus inline-block rounded-2xl bg-primary px-10 py-5 text-3xl font-bold text-primary-foreground">
        Choose groups
      </Link>
    </div>
  );
}
