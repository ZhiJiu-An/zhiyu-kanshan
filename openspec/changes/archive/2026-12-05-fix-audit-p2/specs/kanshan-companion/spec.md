# Spec Delta

## ADDED Requirements

### Requirement: 待办弹窗支持键盘关闭

待办管理弹窗 SHALL 在按下 Esc 时关闭；在标题编辑态按 Esc MUST 只退出编辑而不关闭弹窗。

#### Scenario: 浏览待办时按 Esc

- **WHEN** 用户打开待办管理弹窗并按下 Esc
- **THEN** 弹窗关闭，回到今日待办

#### Scenario: 编辑标题时按 Esc

- **WHEN** 用户双击待办标题进入编辑后按 Esc
- **THEN** 退出编辑并保留原标题，弹窗保持打开
