"use client";

import { useId, useState } from "react";
import { useAccount } from "wagmi";
import { Notice } from "~~/components/copyright/Notice";
import { ReceivedLicenses } from "~~/components/licenses/ReceivedLicenses";
import { WorkCatalog } from "~~/components/works/WorkCatalog";
import { CreditInbox } from "~~/components/works/WorkCredits";
import { OriginInbox } from "~~/components/works/WorkOrigins";

const tabs = [
  { id: "works", label: "Tác phẩm đăng ký" },
  { id: "licenses", label: "Giấy phép nhận" },
  { id: "credits", label: "Lời mời" },
  { id: "origins", label: "Nguồn gốc" },
] as const;

export function MyLibrary() {
  const { address } = useAccount();
  const tabId = useId();
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("works");
  return (
    <>
      <div role="tablist" aria-label="Quản lý của tôi" className="tabs bqs-tabs mt-6">
        {tabs.map(({ id, label }, index) => (
          <button
            key={id}
            id={tabId + id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={tabId + "-panel"}
            tabIndex={tab === id ? 0 : -1}
            className={`tab ${tab === id ? "tab-active" : ""}`}
            onClick={() => setTab(id)}
            onKeyDown={event => {
              let next: number;
              switch (event.key) {
                case "ArrowLeft":
                  next = (index + tabs.length - 1) % tabs.length;
                  break;
                case "ArrowRight":
                  next = (index + 1) % tabs.length;
                  break;
                case "Home":
                  next = 0;
                  break;
                case "End":
                  next = tabs.length - 1;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              setTab(tabs[next].id);
              document.getElementById(tabId + tabs[next].id)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={tabId + "-panel"} aria-labelledby={tabId + tab} tabIndex={0}>
        {!address ? (
          <Notice role="status" className="mt-6" title="Kết nối ví để xem thư viện">
            Kết nối ví ở đầu trang để xem tác phẩm, giấy phép và lời mời của bạn.
          </Notice>
        ) : (
          <div key={`${address}:${tab}`}>
            {tab === "works" && <WorkCatalog mine />}
            {tab === "licenses" && <ReceivedLicenses />}
            {tab === "credits" && <CreditInbox />}
            {tab === "origins" && <OriginInbox />}
          </div>
        )}
      </div>
    </>
  );
}
