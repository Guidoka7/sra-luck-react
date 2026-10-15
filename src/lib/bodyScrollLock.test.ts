import { describe, expect, it } from "vitest";
import { lockBodyScroll } from "./bodyScrollLock";

function page() {
  const properties = new Map<string, {value:string;priority:string}>();
  const style = {
    getPropertyValue: (name:string) => properties.get(name)?.value ?? "",
    getPropertyPriority: (name:string) => properties.get(name)?.priority ?? "",
    setProperty: (name:string,value:string,priority="") => { properties.set(name,{value,priority}); },
    removeProperty: (name:string) => { const old=properties.get(name)?.value??"";properties.delete(name);return old; },
  };
  return { style, document: {body:{style}} as unknown as Pick<Document,"body"> };
}

describe("scroll recovery with overlapping overlays", () => {
  it.each([[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]])("restores scrolling for close order %j", (...order) => {
    const {style,document}=page();
    const releases=[lockBodyScroll(document),lockBodyScroll(document),lockBodyScroll(document)];
    order.forEach((index,i)=>{
      releases[index]();
      expect(style.getPropertyValue("overflow")).toBe(i===2?"":"hidden");
    });
  });
  it("focus can restart its effect while the state modal remains open", () => {
    const {style,document}=page();
    style.setProperty("overflow","auto");
    let focus=lockBodyScroll(document);
    const modal=lockBodyScroll(document);
    focus();focus=lockBodyScroll(document);
    modal();
    expect(style.getPropertyValue("overflow")).toBe("hidden");
    focus();
    expect(style.getPropertyValue("overflow")).toBe("auto");
  });
  it("an exiting state modal overlaps a newly opened report without leaving a lock", () => {
    const {style,document}=page();
    const state=lockBodyScroll(document),report=lockBodyScroll(document);
    state();
    expect(style.getPropertyValue("overflow")).toBe("hidden");
    report();
    expect(style.getPropertyValue("overflow")).toBe("");
  });
  it("cleanup is idempotent, including development remounts", () => {
    const {style,document}=page();
    const first=lockBodyScroll(document);first();first();
    const second=lockBodyScroll(document);first();
    expect(style.getPropertyValue("overflow")).toBe("hidden");
    second();second();
    expect(style.getPropertyValue("overflow")).toBe("");
  });
  it("preserves original overflow priorities, axes and unrelated styles", () => {
    const {style,document}=page();
    style.setProperty("overflow-y","scroll","important");
    style.setProperty("overflow-x","clip");
    const close=lockBodyScroll(document);
    style.setProperty("background","pink");
    close();
    expect(style.getPropertyValue("overflow-y")).toBe("scroll");
    expect(style.getPropertyPriority("overflow-y")).toBe("important");
    expect(style.getPropertyValue("overflow-x")).toBe("clip");
    expect(style.getPropertyValue("background")).toBe("pink");
  });
  it("keeps documents independent and permits repeated open/close cycles", () => {
    const a=page(),b=page();
    const other=lockBodyScroll(b.document);
    for(let i=0;i<100;i++){
      const first=lockBodyScroll(a.document),second=lockBodyScroll(a.document);
      first();second();
      expect(a.style.getPropertyValue("overflow")).toBe("");
    }
    expect(b.style.getPropertyValue("overflow")).toBe("hidden");
    other();
    expect(b.style.getPropertyValue("overflow")).toBe("");
  });
});
