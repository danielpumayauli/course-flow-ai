package courseflow

import _ "embed"

//go:embed README.md
var ReadmeMarkdown string

//go:embed assets/demo.gif
var DemoGIF []byte
