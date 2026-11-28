import type { Metadata } from "next";
import ContractorChecklist from "@/components/tools/ContractorChecklist";
import ToolHeader from "@/components/tools/ToolHeader";

export const metadata: Metadata = {
  title: "Check a contractor",
  description: "What to confirm before you hire a contractor or pay a deposit: license, insurance, bond, deposit size, permits and lien waivers.",
};

export default function CheckContractorPage() {
  return (
    <main className="pt-page-pad">
      <div className="pt-container-wide">
        <ToolHeader
          icon="check"
          label="Check a contractor"
          title="Before you hand over a deposit"
          line="Nine things to confirm before you hire someone or pay a deposit, with how to check each one. Tick them off as you go."
        />
        <div className="max-w-4xl">
          <ContractorChecklist />
        </div>
      </div>
    </main>
  );
}
