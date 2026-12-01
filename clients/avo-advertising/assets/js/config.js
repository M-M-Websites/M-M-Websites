/* AVO Advertising: site settings.
 *
 * formAction: where project requests are sent.
 *   ''  = preview mode. The form checks everything, then shows the exact request AVO
 *         would receive, without sending anything. Use this for demos.
 *   'https://formsubmit.co/avoadvertisement@yahoo.com' = live. Requests are emailed to
 *         AVO by FormSubmit over HTTPS; no keys or passwords live in this file. The first
 *         real request makes FormSubmit email AVO an "Activate Form" link: click it once.
 *         Only switch this on after AVO agrees to the site.
 */
window.AVO_CONFIG = {
  formAction: ''
};
