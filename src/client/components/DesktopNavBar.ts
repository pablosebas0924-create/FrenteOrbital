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
        class="fo-lights hidden lg:flex w-full bg-surface/90 backdrop-blur-md items-center gap-8 px-[clamp(1.5rem,3vw,3rem)] py-2 shrink-0 z-50 relative compact:[zoom:0.85]"
      >
        <div class="flex items-baseline gap-3">
          <frente-logo></frente-logo>
          <div id="game-version" class="l-header__highlightText text-sm"></div>
        </div>
        <button
          class="nav-menu-item ${
            currentPage === "page-play" ? "active" : ""
          } text-white/70 hover:text-white font-bold cursor-pointer transition-colors [&.active]:text-white "
          data-page="page-play"
          data-i18n="main.play"
        ></button>
        <!-- Utility cluster: bell, help, settings and the profile control are
             account/notification/utility affordances rather than page links,
             so they sit tight together at the far end instead of in the nav
             item list. -->
        <div class="ml-auto flex items-center gap-1">
          <nav-utility-icons size="desktop"></nav-utility-icons>
        </div>
      </nav>
    `;
  }
}
