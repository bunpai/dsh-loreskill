# 内置向量模型

`Xenova/bge-small-zh-v1.5`（q8 量化 ONNX，23MB）——BAAI bge-small-zh-v1.5 的
transformers.js 社区转换版，模型本体 MIT 许可证（BAAI, 2024）。

- 上游模型：https://huggingface.co/BAAI/bge-small-zh-v1.5
- ONNX 转换：https://huggingface.co/Xenova/bge-small-zh-v1.5

随插件打包分发，使本地语义召回零运行时下载、离线可用。
用户通过 localEmbeddingModel 配置其他模型时，该模型走运行时下载路径
（缓存于 ~/.dsh/loreskill/models），不影响此目录。
