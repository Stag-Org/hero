export default interface ISessionPage {
  url: string;
  waitForElementSelector?: string; // if user should wait for something to appear
  clickElementSelector?: string;
  clickDestinationUrl?: string; // if click loads a url, this is what it will be
  isRedirect?: boolean;
  // the page's own script opens the next page: a runner waits for that instead of opening it (#300)
  navigatesItself?: boolean;
}
