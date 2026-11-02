# Sample dataset guide

Download the files from `/samples` in the running application, or from `public/samples`.

Use the **Customers** worksheet in `legacy-customers.xlsx` and the **Clients** worksheet in `target-clients.xlsx`. Both workbooks include a second worksheet so the selector can be demonstrated. `mapping-template.xlsx` imports the column pairs below.

With whitespace trimming, numeric and date normalization, and case-sensitive text comparison:

| Key | Expected result | Why |
| --- | --- | --- |
| 1001 | Fully matched | Target first name has extra spaces. Trimming makes it match. |
| 1002 | Fully matched | `02/02/2024` normalizes to `2024-02-02`. |
| 1003 | Mismatched | Email differs. |
| 1004 | Mismatched | Account status differs. |
| 1005 | Fully matched | Both phone values are empty. |
| 1006 | Missing in Target | Present only in the legacy file. |
| 1007 | Duplicate key | Comparison is blocked until you explicitly keep the first row. That first row is then missing in the target file. |
| 1008 | Fully matched | Values agree. |
| 1009 | Missing in Legacy | Present only in the target file. |
| blank row | Ignored | Empty rows are counted separately and are not compared. |

For a composite key, map `first_name` and `last_name` and select both as the primary key. `Ava + Rahman` matches. The duplicate `Duplicate + Key` rows still need the keep-first acknowledgement.
