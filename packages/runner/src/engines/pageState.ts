export interface PageState {
  url: string;
  title: string;
  content?: string;
  screenshot?: string; // base64 encoded
}

export async function capturePageState(page: any): Promise<PageState> {
  return {
    url: page.url(),
    title: await page.title(),
    content: await page.content(),
  };
}

export async function captureScreenshot(page: any): Promise<string> {
  const screenshot = await page.screenshot({
    type: "png",
    encoding: "base64",
    fullPage: false,
  });
  return screenshot;
}
