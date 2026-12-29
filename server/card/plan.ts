import { readPlanCardPayload } from "../src/card/PlanCardPayload.js";
import { PlanHost } from "./PlanHost.js";
import { PlanView } from "./PlanView.js";

/**
 * The plan card, put together: the host link and the page's faces. Each
 * knows nothing of the other; this file introduces them.
 */

const host = new PlanHost();
const view = new PlanView(() => Date.now(), {
  open: (url) => {
    void host.openLink(url).then((opened) => {
      if (!opened) view.showLink(url);
    });
  },
  say: (text) => void host.say(text),
  watch: (report) => host.watchUsage(report),
});

host.onDelivered = (result) => view.show(readPlanCardPayload(result));
host.onLocale = (locale) => view.setLocale(locale);

host.open().catch(() => {
  // No host answered: the card was opened outside one. Nothing to show.
  view.show(null);
});
