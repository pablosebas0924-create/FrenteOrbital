import { LitElement, html } from "lit";
import { customElement } from "lit/decorators.js";
import "./FrenteLogo";
import { NavNotificationsController } from "./NavNotificationsController";
import "./NavUtilityIcons";

@customElement("desktop-nav-bar")
export class DesktopNavBar extends LitElement {
  private _notifications = new NavNotificationsController(this);

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("showPage", this._onShowPage);

    const current = window.currentPageId;
    if (current) {
      // Wait for render
      void this.updateComplete.then(() => {
        this._updateActiveState(current);
      });
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("showPage", this._onShowPage);
  }

  private _onShowPage = (e: Event) => {
    const pageId = (e as CustomEvent).detail;
    this._updateActiveState(pageId);
  };

  private _updateActiveState(pageId: string) {
    this.querySelectorAll(".nav-menu-item").forEach((el) => {
      if ((el as HTMLElement).dataset.page === pageId) {
        el.classList.add("active");
      } else {
        el.classList.remove("active");
      }
    });
  }

  render() {
    window.currentPageId ??= "page-play";
    const currentPage = window.currentPageId;

    // Lower on compact screens (styles.css), e.g. Poki's frame. The row inside
    // has the widths and paddings of MainLayout and PlayPage, so it lines up
    // with the page. The big logo is on the page itself: this one only shows
    // while another page covers it.
    return html`
      <nav
        class="hidden lg:block w-full bg-surface/90 backdrop-blur-md border-b border-white/10 px-[clamp(1.5rem,3vw,3rem)] compact:px-4 shrink-0 z-50 relative"
      >
        <div
          class="mx-auto flex h-16 compact:h-12 w-full lg:max-w-[20cm] 2xl:max-w-[24cm] desktop:lg:max-w-[min(100%,clamp(80rem,50%,90rem))] items-center gap-6 px-4"
        >
          <frente-logo class="hidden in-[.page-open]:block"></frente-logo>
          <button
            class="nav-menu-item ${
              currentPage === "page-play" ? "active" : ""
            } h-full border-b-2 border-transparent px-1 text-sm font-bold tracking-wider uppercase text-white/70 cursor-pointer transition-colors duration-150 motion-reduce:transition-none hover:text-white active:text-cyan-200 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-cyan-300 [&.active]:border-cyan-400 [&.active]:text-white"
            data-page="page-play"
            data-i18n="main.play"
          ></button>
          <div id="game-version" class="l-header__highlightText ml-auto"></div>
          <!-- Utility cluster: bell, help, settings and the profile control are
               account/notification/utility affordances rather than page links,
               so they sit tight together behind a divider instead of in the nav
               item list. -->
          <div
            class="flex items-center gap-1 pl-4 -ml-2 border-l border-white/10"
          >
            <nav-utility-icons size="desktop"></nav-utility-icons>
          </div>
        </div>
      </nav>
    `;
  }
}
