# Affinity Community Scripts

![Affinity Community Scripts in Script Manager for Affinity](readme/community.png)

**[Browse scripts online](https://jirikrblich.github.io/Affinity-Community-Scripts/)** · [Get Script Manager](https://github.com/JiriKrblich/Affinity-script-manager/releases)

## Install from your browser

1. Open Affinity, enable its local MCP server and allow saving scripts. Make sure **Window → General → Scripts** has a category.
2. Open a script in the web directory. Review its source and check all your Scripts categories for existing copies. MCP may only see the first category.
3. Choose **Install in Affinity** and confirm. Allow local network access if your browser asks. The website connects to Affinity on this computer and saves the script without running it. It does not create a copy in Script Manager.

The installer checks the downloaded file against the SHA-256 digest for its published ID and version. This verifies the file contents, not the safety of the code. Install only scripts you trust.

If your browser blocks local connections, use **Download script** and import the file in Script Manager, or find it in **Community** inside the app. A new revision may be visible before its [distribution entry](DISTRIBUTION.md) is available.

## 🛠 How to Share Your Script

Got a script you made that could help others? We’d love to add it to the marketplace! 

You don't need to know how to use Git or Pull Requests. Just open a new **Issue** and tell us about your script!

### Steps to Submit:
1. Go to the [Issues tab](../../issues) at the top of this page.
2. Click the green **New Issue** button.
3. Copy and paste the template below into the issue and fill in your details:

```text
**Script Name:** (e.g., Auto Layer Renamer)

**Author:** (Your name or handle)

**Contact:** (Your email, website,..)

**Description:** (What does this script do? How should it be used?)

**Preview image:** (drag and drop 16x9 preview image)

**Version:** (Version of script)

**Code:**
Your javascript code or URL link
```

4. Click Submit new issue.

### What happens next?
The repository maintainers will review your code to ensure it's safe and works as intended. Once approved, we will manually add it to the registry.json and upload your .js file. Your script will then instantly appear in the Script Manager app for everyone to enjoy!

## 📜 Contribution Guidelines
To keep the marketplace safe and useful:

- No malicious code: All submissions are reviewed.
- No duplicates: If you have similar script, its better to commit update to existing one and tag original author
