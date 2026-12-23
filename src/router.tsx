import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { installScrollKeeper } from "./lib/scroll-keeper";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Jump to the new page's position at once. With html's smooth scrolling
    // a new page used to open at the old page's offset and glide to the top
    // while it faded in, which read as the screen being dragged.
    scrollRestorationBehavior: "instant",
    // Page changes animate inside the app (see .page-enter): the browser's
    // View Transitions blinked and hid the fixed tab bar on some phones.
    defaultViewTransition: false,
    // Load a page's code as soon as a finger touches its link, so the
    // switch never waits on the network.
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
    defaultPreloadStaleTime: 0,
  });

  // Back/forward also waits for lists that arrive after the page renders.
  installScrollKeeper();

  return router;
};
